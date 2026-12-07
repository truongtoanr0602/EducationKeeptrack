using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using EducationKeeptrack.Billing.Application;

namespace ApiTests;

// The teacher chooses how parents pay: a VietQR made with the amount, or the bank's own static QR they uploaded.
public sealed class PaymentQrModeTests
{
    private const string Generated = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZWQAAAAASUVORK5CYII=";
    private const string Static = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVR4nGNg+M/A8B8ABQEB/11pNdkAAAAASUVORK5CYII=";
    private const string Recipient = "/api/billing/recipient";

    private sealed class Stub : IVietQrGenerator
    {
        public int Calls;
        public Task<byte[]?> GenerateAsync(RecipientView recipient, string amountVnd, string content, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult<byte[]?>(Convert.FromBase64String(Generated));
        }
    }

    private static async Task<HttpClient> Teacher(TestApplication app, string email)
    {
        await app.AddTeacher(email);
        var client = app.Client();
        await TestApplication.Login(client, email);
        return client;
    }

    private static Task<HttpResponseMessage> Save(HttpClient client, long version, string? image, string? mode, string accountNo = "0123456789") =>
        TestApplication.Post(client, Recipient, new { bankBin = "970436", bankName = "Vietcombank", accountNo, accountName = "NGUYEN VAN AN", staticQrBase64 = image, version, qrMode = mode });

    private static async Task<JsonElement> Read(HttpClient client) => await client.GetFromJsonAsync<JsonElement>(Recipient);

    private static async Task<JsonElement> Sample(HttpClient client)
    {
        var response = await TestApplication.Post(client, $"{Recipient}/sample-qr", new { amountVnd = "150000" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Static_mode_always_shows_the_uploaded_qr_and_vietqr_mode_makes_one_with_the_amount()
    {
        var stub = new Stub();
        await using var app = new TestApplication { QrGenerator = stub }; await app.InitializeAsync();
        using var client = await Teacher(app, $"qrmode-{Guid.NewGuid():N}@example.test");

        // A new recipient defaults to VietQR.
        Assert.Equal(HttpStatusCode.OK, (await Save(client, 0, Static, null)).StatusCode);
        var saved = await Read(client);
        Assert.Equal("vietqr", saved.GetProperty("qrMode").GetString());
        var sample = await Sample(client);
        Assert.Equal("vietqr", sample.GetProperty("qrKind").GetString());
        Assert.Equal("data:image/png;base64," + Generated, sample.GetProperty("qrDataUrl").GetString());
        Assert.Equal(1, stub.Calls);

        // Static mode keeps the saved image (null = unchanged) and never asks VietQR.
        Assert.Equal(HttpStatusCode.OK, (await Save(client, saved.GetProperty("version").GetInt64(), null, "static")).StatusCode);
        saved = await Read(client);
        Assert.Equal("static", saved.GetProperty("qrMode").GetString());
        Assert.True(saved.GetProperty("hasStaticQr").GetBoolean());
        sample = await Sample(client);
        Assert.Equal("static", sample.GetProperty("qrKind").GetString());
        Assert.Equal("data:image/png;base64," + Static, sample.GetProperty("qrDataUrl").GetString());
        Assert.Equal(1, stub.Calls);

        // Saving again without a mode keeps static.
        Assert.Equal(HttpStatusCode.OK, (await Save(client, saved.GetProperty("version").GetInt64(), null, null)).StatusCode);
        Assert.Equal("static", (await Read(client)).GetProperty("qrMode").GetString());
    }

    [Fact]
    public async Task Static_mode_needs_an_image_and_an_unknown_mode_is_refused()
    {
        await using var app = new TestApplication { QrGenerator = new Stub() }; await app.InitializeAsync();
        using var client = await Teacher(app, $"qrmode-bad-{Guid.NewGuid():N}@example.test");

        var noImage = await Save(client, 0, null, "static");
        Assert.Equal(HttpStatusCode.BadRequest, noImage.StatusCode);
        Assert.Contains("Chế độ QR tĩnh cần ảnh", await noImage.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, 0, Static, "momo")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Save(client, 0, Static, "static")).StatusCode);
        var version = (await Read(client)).GetProperty("version").GetInt64();
        // Removing the image, or changing the account without a new image, cannot leave static mode without a QR.
        Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, version, "", null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, version, null, null, accountNo: "9876543210")).StatusCode);
        // Switching back to VietQR while removing the image is fine.
        Assert.Equal(HttpStatusCode.OK, (await Save(client, version, "", "vietqr")).StatusCode);
        var saved = await Read(client);
        Assert.Equal("vietqr", saved.GetProperty("qrMode").GetString());
        Assert.False(saved.GetProperty("hasStaticQr").GetBoolean());
    }
}
