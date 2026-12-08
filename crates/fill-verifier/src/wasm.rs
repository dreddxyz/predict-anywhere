use crate::{verify, Outcome};
use serde::Deserialize;
use serde_json::Value;
use std::cell::RefCell;

// Rust owns both buffers. JS copies the reply before the next synchronous call.
thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[derive(Deserialize)]
struct Request {
    order: String,
    history: Value,
    rpc: Option<Value>,
}

#[no_mangle]
pub extern "C" fn input_buffer(len: usize) -> *mut u8 {
    if len == 0 || len > 1024 * 1024 {
        return std::ptr::null_mut();
    }
    INPUT.with_borrow_mut(|b| {
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn evaluate() -> usize {
    let outcome = INPUT.with_borrow(|b| match serde_json::from_slice::<Request>(b) {
        Ok(request) => verify(&request.order, &request.history, request.rpc.as_ref()),
        Err(_) => Outcome::Invalid("Malformed verification input."),
    });
    OUTPUT.with_borrow_mut(|b| {
        b.clear();
        serde_json::to_writer(&mut *b, &outcome).expect("writing JSON to a Vec");
        b.len()
    })
}
#[no_mangle]
pub extern "C" fn output_buffer() -> *const u8 {
    OUTPUT.with_borrow(|b| b.as_ptr())
}
