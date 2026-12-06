using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net;

namespace ServiceBusExample;

public sealed record CaptureEvent(
    int SchemaVersion,
    string EventId,
    string CaptureId,
    string MessageId,
    string Namespace,
    string Destination,
    string Type,
    string Service,
    DateTimeOffset OccurredAt,
    string? Subscription = null,
    string? Body = null,
    string? Provider = null,
    string? DestinationType = null);

// Best-effort reporting. Never turn telemetry failure into message redelivery.
public sealed class CaptureSink(HttpClient http, string token, bool strict = false)
{
    private static readonly System.Text.Json.JsonSerializerOptions JsonOptions = new(System.Text.Json.JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };

    public async Task ReportAsync(CaptureEvent capture)
    {
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(3));
        try
        {
            for (var attempt = 0; ; attempt++)
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(budget.Token);
                timeout.CancelAfter(TimeSpan.FromMilliseconds(850));
                try
                {
                    using var request = new HttpRequestMessage(HttpMethod.Post, "events");
                    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                    request.Content = JsonContent.Create(capture, options: JsonOptions);
                    using var response = await http.SendAsync(request, timeout.Token);
                    response.EnsureSuccessStatusCode();
                    Console.WriteLine($"[capture] {capture.Type} reported captureId={capture.CaptureId}");
                    return;
                }
                catch (Exception error) when (attempt < 2 && !budget.IsCancellationRequested && IsTransient(error))
                {
                    await Task.Delay(TimeSpan.FromMilliseconds(100 * (attempt + 1)), budget.Token);
                }
            }
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException)
        {
            if (strict) throw;
            Console.Error.WriteLine($"[capture warning] {capture.Type} was not persisted: {error.Message}");
        }
    }

    private static bool IsTransient(Exception error) => error is OperationCanceledException
        || error is HttpRequestException request &&
            (request.StatusCode is null or HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests
                || (int)request.StatusCode >= 500);
}
