#[test]
fn test_calc_unit() {
    let sample: i32 = 42;
    let copy = compliant_rust_service::calc::read_aligned_copy(&sample);
    assert_eq!(copy, 42);
}
