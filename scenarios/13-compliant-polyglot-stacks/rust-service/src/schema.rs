diesel::table! {
    invoices (id) {
        id -> Int8,
        total_cents -> Int8,
    }
}
