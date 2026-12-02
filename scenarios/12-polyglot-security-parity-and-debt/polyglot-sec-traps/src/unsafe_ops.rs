use std::process::Command;

pub fn invoke_shell(arg: &str) {
    let _ = Command::new("sh").arg("-c").arg(arg);
}

pub fn undocumented_unsafe(ptr: *const i32) -> i32 {
    unsafe { *ptr }
}

pub fn expired_ignore_trap() {
    let _ = Command::new("bash"); // qa-11x-ignore SEC-03: legacy shim awaiting refactor expires=2025-01-15
}

pub fn untriggered_ignore_trap() {
    let _ = Command::new("bash"); // qa-11x-ignore SEC-03: temporary workaround pending owner assignment
}
