namespace CompliantDotnet.Services;

public sealed class Pricing
{
    public decimal ApplyDiscount(decimal amount, decimal rate) => amount * (1m - rate);
}

public sealed class PricingDbContext
{
    public DbSet<Pricing> Prices { get; set; } = null!;
}

public sealed class DbSet<T> { }
