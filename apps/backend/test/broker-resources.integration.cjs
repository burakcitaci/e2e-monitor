// Real Docker management operations, isolated from the normal application database.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { get } = require('node:http');
const { resolve } = require('node:path');
const mongoose = require('mongoose');
const { ServiceBusAdministrationClient } = require('@azure/service-bus');
const {
  SQSClient,
  GetQueueAttributesCommand,
  DeleteQueueCommand,
  SetQueueAttributesCommand,
} = require('@aws-sdk/client-sqs');
const {
  SNSClient,
  GetTopicAttributesCommand,
  DeleteTopicCommand,
  ListSubscriptionsByTopicCommand,
} = require('@aws-sdk/client-sns');

const exampleProcesses = new Set();
function runExample(args, environment, listen = false, expectedCode = 0) {
  const child = spawn(
    'dotnet',
    [
      resolve('examples/servicebus-csharp/bin/smoke/ServiceBusExample.dll'),
      ...args,
    ],
    {
      windowsHide: true,
      env: { ...process.env, ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  exampleProcesses.add(child);
  let output = '';
  let onListening;
  const ready = listen
    ? new Promise((done) => {
        onListening = done;
      })
    : Promise.resolve();
  child.stdout.on('data', (data) => {
    output += data.toString();
    if (output.includes('Listening on')) onListening?.();
  });
  child.stderr.on('data', (data) => {
    output += data.toString();
  });
  const done = new Promise((resolveRun, reject) => {
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(`C# process timed out: ${output}`));
    }, 45000);
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      exampleProcesses.delete(child);
      if (code === expectedCode) resolveRun(output);
      else reject(new Error(`C# process exited ${code}: ${output}`));
    });
  });
  // A subscriber may exit while its publisher is starting; observe early failures.
  done.catch(() => undefined);
  return {
    done,
    ready: Promise.race([
      ready,
      done.then(() => {
        if (listen)
          throw new Error(`Subscriber exited before readiness: ${output}`);
      }),
    ]),
  };
}

async function verifyMessaging(
  resource,
  base,
  db,
  queueUrl = false,
  subscriberQueue = null,
  topicArn = false,
) {
  const isSns = resource.provider === 'aws' && resource.type === 'topic';
  const destination = queueUrl
    ? ['--queue-url', resource.brokerAddress]
    : resource.type === 'queue'
      ? ['--queue', resource.name]
      : isSns
        ? ['--topic', topicArn ? resource.brokerAddress : resource.name]
        : ['--topic', resource.name, '--subscription', 'logging-service'];
  const common = [
    '--provider',
    resource.provider,
    ...destination,
    '--capture-api',
    `${base}/`,
    '--capture-token',
    'broker-smoke-token',
  ];
  // subscription is a receive option, so remove it for topic publishers.
  const publish = common.filter(
    (argument, index) =>
      argument !== '--subscription' && common[index - 1] !== '--subscription',
  );
  const environment = {
    SERVICE_BUS_CONNECTION_STRING:
      'Endpoint=sb://localhost;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;',
    AWS_ENDPOINT_URL: 'http://localhost:4566',
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    SERVICE_BUS_QUEUE: '',
  };
  const subscriber = runExample(
    [
      'subscribe',
      ...common,
      ...(isSns
        ? [topicArn ? '--subscription' : '--queue', subscriberQueue.name]
        : []),
      '--receiver',
      'smoke-consumer',
      '--max-messages',
      '1',
    ],
    environment,
    true,
  );
  await subscriber.ready;
  const body = `C# smoke ${resource.name} ${queueUrl ? 'queue-url' : 'name'}`;
  const sent = await runExample(
    ['publish', ...publish, '--sender', 'smoke-publisher', '--body', body],
    environment,
  ).done;
  const received = await subscriber.done;
  assert(
    !sent.includes('[capture warning]') &&
      !received.includes('[capture warning]'),
    'Capture reports must succeed',
  );
  const captureId = /captureId=([a-f\d-]{36})/i.exec(sent)?.[1];
  assert(captureId, 'Publisher must emit a capture ID');
  const record = await db
    .collection('CapturedMessages')
    .findOne({ 'state.captureId': captureId });
  assert(record, 'C# capture must be persisted');
  assert.equal(record.state.provider, resource.provider);
  assert.equal(record.state.destinationType, resource.type);
  assert.equal(record.state.destination, resource.name);
  assert.equal(record.state.sent.body, body);
  assert.equal(record.state.deliveries[0].service, 'smoke-consumer');
  if (isSns)
    assert.equal(record.state.deliveries[0].subscription, subscriberQueue.name);
  assert(
    record.state.deliveries[0].receivedAt &&
      record.state.deliveries[0].completedAt,
  );
  const response = await fetch(
    `${base}/tracked-messages/tracking/summary?${new URLSearchParams({ id: captureId, range: 'hour', status: 'completed' })}`,
  );
  assert.equal(response.status, 200);
  const { data: summary } = await response.json();
  assert.equal(summary.counts.total, 1);
  assert.equal(summary.items.length, 1);
  assert.equal(summary.items[0]._id, record._id);
  assert.equal(summary.items[0].subscriberCount, 1);
  assert.equal(summary.items[0].completedCount, 1);
  assert.equal('body' in summary.items[0], false);
  console.log(
    `PASS C# ${resource.provider} ${resource.type}${queueUrl ? ' URL' : ''}: send + receive + complete + MongoDB capture`,
  );
}

function isHealthy(url) {
  return new Promise((resolveHealth) => {
    const request = get(url, (response) => {
      response.resume();
      resolveHealth(response.statusCode === 200);
    });
    const timeout = setTimeout(() => {
      request.destroy();
      resolveHealth(false);
    }, 1000);
    request.once('error', () => resolveHealth(false));
    request.once('close', () => clearTimeout(timeout));
  });
}

async function waitForHealth(url, label, checkProcess) {
  for (let attempt = 0; attempt < 60; attempt++) {
    checkProcess?.();
    if (await isHealthy(url)) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`${label} did not become ready at ${url}`);
}

async function assertPolicyWrites(base, db) {
  const legacy = {
    name: 'Legacy policy',
    provider: 'azure',
    sourceService: 'a|b',
    destinationService: 'c',
    destination: 'policy-test-topic',
    subscription: 'policy-test-subscription',
    thresholdSeconds: 1,
    enabled: false,
  };
  const policies = db.collection('Policies');
  const { insertedId } = await policies.insertOne({ ...legacy });
  const write = (method, body, id) =>
    fetch(`${base}/policies${id ? `/${id}` : ''}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  const duplicate = await write('POST', { ...legacy, sourceService: 'A|B' });
  assert.equal(duplicate.status, 409);
  const disambiguated = await write('POST', {
    ...legacy,
    sourceService: 'a',
    destinationService: 'b|c',
  });
  assert.equal(disambiguated.status, 201);

  const concurrent = await Promise.all([
    write('PATCH', { thresholdSeconds: 2 }, insertedId),
    write('PATCH', { destination: 'new-policy-topic' }, insertedId),
  ]);
  assert.deepEqual(
    concurrent.map((response) => response.status),
    [200, 200],
  );
  const saved = await policies.findOne({ _id: insertedId });
  assert.equal(saved.thresholdSeconds, 2);
  assert.equal(saved.destination, 'new-policy-topic');
  assert.match(saved.identity, /^v2:/);
  assert.equal(
    (
      await write('POST', {
        ...legacy,
        thresholdSeconds: 2,
        destination: saved.destination,
      })
    ).status,
    409,
  );
  console.log(
    'PASS policy identity: legacy records and concurrent partial writes',
  );
}

async function assertPolicyNotifications(base, db) {
  const evaluatedBefore = new Date(Date.now() - 10_000);
  const occurredAt = new Date(Date.now() - 3_000).toISOString();
  const destination = 'policy-notification-topic';
  const subscription = 'consumer';
  const { insertedId } = await db.collection('Policies').insertOne({
    name: 'Notification smoke',
    provider: 'azure',
    namespace: 'local',
    sourceService: 'publisher',
    destinationService: 'receiver',
    destination,
    subscription,
    thresholdSeconds: 1,
    evaluationWindowMinutes: 30,
    requiredSuccessPercentage: 95,
    minimumSampleCount: 1,
    effectiveFrom: evaluatedBefore,
    updatedAt: evaluatedBefore,
    enabled: true,
  });
  const captures = db.collection('CapturedMessages');
  await captures.insertOne({
    _id: 'notification-smoke',
    state: {
      namespace: 'local',
      destination,
      messageId: 'notification-smoke',
      sent: { service: 'publisher', occurredAt },
      deliveries: [],
    },
  });
  async function evaluate() {
    const response = await fetch(`${base}/policies/${insertedId}/evaluate`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
    });
    assert(response.ok);
    return (await response.json()).data;
  }
  assert.equal((await evaluate()).status, 'fail');
  assert.equal((await evaluate()).status, 'fail');
  await captures.updateOne(
    { _id: 'notification-smoke' },
    {
      $set: {
        'state.deliveries': [
          {
            service: 'receiver',
            subscription,
            receivedAt: occurredAt,
          },
        ],
      },
    },
  );
  assert.equal((await evaluate()).status, 'pass');
  assert.equal((await evaluate()).status, 'pass');
  const response = await fetch(`${base}/policy-notifications`, {
    signal: AbortSignal.timeout(10000),
  });
  assert(response.ok);
  const { data } = await response.json();
  assert.deepEqual(
    data.map(({ kind }) => kind),
    ['recovered', 'breached'],
  );
  console.log('PASS policy notifications: one breach and one recovery');
}

async function main() {
  const id = randomUUID().replaceAll('-', '');
  const database = `e2e_broker_smoke_${id}`;
  const port = 3017;
  const base = `http://127.0.0.1:${port}/api/v1`;
  const connection =
    'Endpoint=sb://localhost:5300;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;';
  const uri = 'mongodb://testuser:testpass@localhost:27017/';
  const azure = new ServiceBusAdministrationClient(connection);
  const options = {
    endpoint: 'http://localhost:4566',
    region: 'us-east-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  };
  const sqs = new SQSClient(options);
  const sns = new SNSClient(options);
  const owned = [];
  const cleanupErrors = [];
  let db;
  let server;
  try {
    await waitForHealth(
      'http://127.0.0.1:5300/health',
      'Azure Service Bus emulator',
    );
    // Do not send requests to, or stop, an unrelated process already using the port.
    const net = require('node:net');
    await new Promise((resolvePort, reject) => {
      const probe = net.createServer();
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', () => probe.close(resolvePort));
    });
    server = spawn(process.execPath, [resolve('apps/backend/dist/main.js')], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PORT: String(port),
        MONGO_URI: uri,
        MONGO_MESSAGE_DB: database,
        MONGO_AUTH_SOURCE: 'admin',
        SERVICE_BUS_ADMIN_CONNECTION_STRING: connection,
        AWS_ENDPOINT_URL: options.endpoint,
        AWS_REGION: options.region,
        AWS_ACCESS_KEY_ID: 'test',
        AWS_SECRET_ACCESS_KEY: 'test',
        CAPTURE_TOKEN: 'broker-smoke-token',
        MONITOR_ACCESS_MODE: 'local',
        THROTTLE_LIMIT: '1000',
      },
    });
    await waitForHealth(`${base}/health/ready`, 'Isolated API', () => {
      if (server.exitCode !== null)
        throw new Error('Isolated API exited before readiness');
    });
    db = await mongoose
      .createConnection(uri, { dbName: database, authSource: 'admin' })
      .asPromise();
    await assertPolicyWrites(base, db);
    await assertPolicyNotifications(base, db);
    for (const [provider, type] of [
      ['azure', 'queue'],
      ['azure', 'topic'],
      ['aws', 'queue'],
      ['aws', 'topic'],
    ]) {
      const resource = {
        provider,
        type,
        name: `e2e-smoke-${id}-${provider}-${type}`,
        status: 'active',
        ...(provider === 'azure' && type === 'topic'
          ? { subscriptions: ['logging-service'] }
          : {}),
      };
      async function create() {
        const response = await fetch(`${base}/message-resources/resources`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(resource),
          signal: AbortSignal.timeout(30000),
        });
        const result = await response.json();
        assert(response.ok, `${provider} ${type}: ${JSON.stringify(result)}`);
        return result.data;
      }
      const saved = await create();
      owned.push(saved);
      assert.equal(
        (await create()).id,
        saved.id,
        'Retry must preserve the catalog ID',
      );
      assert.equal(
        await db
          .collection('MessagingResources')
          .countDocuments({ name: resource.name, provider, type }),
        1,
      );
      const row = await db
        .collection('MessagingResources')
        .findOne({ id: saved.id });
      assert.equal(row.brokerAddress, saved.brokerAddress);
      const verificationResponse = await fetch(
        `${base}/message-resources/resources/${saved.id}/verification`,
        { signal: AbortSignal.timeout(15000) },
      );
      assert.equal(verificationResponse.status, 200);
      const { data: verification } = await verificationResponse.json();
      assert.equal(verification.status, 'verified');
      assert.deepEqual(verification.missingSubscriptions, []);
      assert(Number.isFinite(Date.parse(verification.checkedAt)));
      if (provider === 'azure') {
        assert(
          await (type === 'queue'
            ? azure.queueExists(resource.name)
            : azure.topicExists(resource.name)),
        );
        if (type === 'topic')
          assert(
            await azure.subscriptionExists(resource.name, 'logging-service'),
          );
      } else if (type === 'queue') {
        await sqs.send(
          new GetQueueAttributesCommand({ QueueUrl: saved.brokerAddress }),
        );
      } else {
        await sns.send(
          new GetTopicAttributesCommand({ TopicArn: saved.brokerAddress }),
        );
      }
      console.log(
        `PASS ${provider} ${type}: broker + MongoDB + idempotent retry`,
      );
      if (process.argv.includes('--messaging')) {
        if (provider === 'aws' && type === 'topic') {
          const queue = owned.find(
            (item) => item.provider === 'aws' && item.type === 'queue',
          );
          const attributes = await sqs.send(
            new GetQueueAttributesCommand({
              QueueUrl: queue.brokerAddress,
              AttributeNames: ['QueueArn'],
            }),
          );
          const queueArn = attributes.Attributes.QueueArn;
          await sqs.send(
            new SetQueueAttributesCommand({
              QueueUrl: queue.brokerAddress,
              Attributes: {
                Policy: JSON.stringify({
                  Version: '2012-10-17',
                  Statement: [
                    {
                      Sid: 'PreservedSmokeRule',
                      Effect: 'Deny',
                      Principal: '*',
                      Action: 'sqs:PurgeQueue',
                      Resource: queueArn,
                    },
                  ],
                }),
              },
            }),
          );
          await verifyMessaging(saved, base, db, false, queue);
          await verifyMessaging(saved, base, db, false, queue, true);
          const subscriptions = await sns.send(
            new ListSubscriptionsByTopicCommand({
              TopicArn: saved.brokerAddress,
            }),
          );
          assert.equal(
            subscriptions.Subscriptions.filter(
              (item) => item.Endpoint === queueArn,
            ).length,
            1,
            'Repeated subscribe must reuse the SNS subscription',
          );
          const result = await sqs.send(
            new GetQueueAttributesCommand({
              QueueUrl: queue.brokerAddress,
              AttributeNames: ['Policy'],
            }),
          );
          const statements = JSON.parse(result.Attributes.Policy).Statement;
          assert(
            statements.some((item) => item.Sid === 'PreservedSmokeRule'),
            'Existing queue policy must be preserved',
          );
          const grants = statements.filter((item) =>
            item.Sid.startsWith('E2ECaptureSns'),
          );
          assert.equal(grants.length, 1);
          assert.equal(
            grants[0].Condition.ArnEquals['aws:SourceArn'],
            saved.brokerAddress,
          );
          assert.equal(grants[0].Resource, queueArn);
          console.log(
            'PASS SNS binding: existing queue policy preserved, topic-scoped grant, idempotent subscription',
          );
        } else {
          await verifyMessaging(saved, base, db);
          if (provider === 'aws') await verifyMessaging(saved, base, db, true);
        }
      }
    }
    if (process.argv.includes('--messaging')) {
      const invalid = await runExample(
        ['publish', '--provider', 'invalid'],
        {},
        false,
        1,
      ).done;
      assert(invalid.includes('--provider must be azure or aws'));
      const conflicting = await runExample(
        ['subscribe', '--provider', 'aws', '--topic', 'events'],
        {},
        false,
        1,
      ).done;
      assert(
        conflicting.includes('SNS subscribe requires an existing SQS queue'),
      );
    }
  } finally {
    for (const child of exampleProcesses) child.kill();
    for (const resource of owned.reverse()) {
      try {
        if (resource.provider === 'azure') {
          await (resource.type === 'queue'
            ? azure.deleteQueue(resource.name)
            : azure.deleteTopic(resource.name));
        } else if (resource.type === 'queue') {
          await sqs.send(
            new DeleteQueueCommand({ QueueUrl: resource.brokerAddress }),
          );
        } else
          await sns.send(
            new DeleteTopicCommand({ TopicArn: resource.brokerAddress }),
          );
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (db) {
      try {
        await db.dropDatabase();
      } catch (error) {
        cleanupErrors.push(error);
      } finally {
        await db.close();
      }
    }
    if (server && server.exitCode === null) {
      const stopped = new Promise((done) => server.once('exit', done));
      server.kill();
      await stopped;
    }
    sqs.destroy();
    sns.destroy();
  }
  if (cleanupErrors.length)
    throw new AggregateError(
      cleanupErrors,
      'Failed to clean up temporary smoke resources',
    );
}
let finished = false;
process.once('beforeExit', () => {
  if (!finished) {
    console.error('Live broker smoke test exited before completing its checks');
    process.exitCode = 1;
  }
});
void main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    finished = true;
  });
