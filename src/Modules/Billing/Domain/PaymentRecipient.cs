namespace EducationKeeptrack.Billing.Domain;

public sealed class PaymentRecipient
{
    public string OwnerId { get; set; } = "";
    public string BankBin { get; set; } = "";
    public string BankName { get; set; } = "";
    public string AccountNo { get; set; } = "";
    public string AccountName { get; set; } = "";
    public byte[]? StaticQr { get; set; }
    /// <summary>"vietqr": a QR with the amount is made per request, the static image is only a fallback. "static": the uploaded image is always shown.</summary>
    public string QrMode { get; set; } = "vietqr";
    public long Version { get; set; }
}
