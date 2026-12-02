pub fn safe_sum(a: i32, b: i32) -> i32 {
    a + b
}

// Anti-false-positive fixture: inline #[cfg(test)] must NOT trigger production SEC-03
#[cfg(test)]
mod tests {
    use super::safe_sum;
    use std::process::Command;

    #[test]
    fn test_inline_cfg_test_is_ignored() {
        assert_eq!(safe_sum(2, 3), 5);
        let _ = Command::new("sh");
        unsafe {
            let val = 42;
            assert_eq!(val, 42);
        }
    }
}
