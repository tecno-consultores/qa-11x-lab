pub fn read_aligned_copy(value: &i32) -> i32 {
    let ptr: *const i32 = value;
    // SAFETY: ptr originates from a valid immutable reference and is aligned.
    unsafe { *ptr }
}

#[cfg(test)]
mod tests {
    use super::read_aligned_copy;

    #[test]
    fn test_read_aligned_copy() {
        assert_eq!(read_aligned_copy(&7), 7);
    }
}
