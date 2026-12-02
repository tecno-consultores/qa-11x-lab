namespace CompliantDotnet.Tests;

public sealed class PricingTests
{
    public void ApplyDiscount_ComputesExpectedAmount()
    {
        var svc = new CompliantDotnet.Services.Pricing();
        if (svc.ApplyDiscount(100m, 0.1m) != 90m) throw new System.Exception("unexpected");
    }
}
