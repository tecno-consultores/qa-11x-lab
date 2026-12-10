using Xunit;

namespace CompliantDotnet.Tests;

public sealed class PricingTests
{
    [Fact]
    public void ApplyDiscount_ComputesExpectedAmount()
    {
        var svc = new CompliantDotnet.Services.Pricing();
        Assert.Equal(90m, svc.ApplyDiscount(100m, 0.1m));
    }
}
