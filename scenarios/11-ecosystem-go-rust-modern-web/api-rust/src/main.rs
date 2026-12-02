pub enum InvoiceState {
    DRAFT,
    ISSUED,
    PAID,
}

pub struct InvoiceRecord {
    pub id: u64,
    pub customer_code: String,
    pub total_cents: i64,
    pub notes: Option<String>,
}

#[get("/api/v1/billing/plans")]
pub async fn list_plans() -> &'static str {
    "[]"
}

pub fn build_router() {
    let _router = Router::new()
        .route("/health", get(health_check))
        .route("/api/v1/billing/invoices", get(list_invoices).post(create_invoice))
        // Seeded orphan endpoint: never called by consumers
        .route("/api/v1/billing/legacy-audit", delete(legacy_audit));
}

async fn health_check() -> &'static str { "ok" }
async fn list_invoices() -> &'static str { "[]" }
async fn create_invoice() -> &'static str { "created" }
async fn legacy_audit() -> &'static str { "deleted" }
