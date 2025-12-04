use actix_web::{post, get, web, App, HttpServer, Responder};
use serde::{Serialize, Deserialize};
use std::sync::Mutex;
use lazy_static::lazy_static;

#[derive(Serialize, Deserialize, Clone)]
struct SendRequest {
    zaddr: String,
    memo: String,
}

lazy_static! {
    static ref MEMO_STORE: Mutex<Vec<SendRequest>> = Mutex::new(Vec::new());
}

#[post("/send")]
async fn send(req: web::Json<SendRequest>) -> impl Responder {
    let mut store = MEMO_STORE.lock().unwrap();
    store.push(req.into_inner());
    format!("fake_txid")
}

#[get("/memos/{zaddr}")]
async fn get_memos(path: web::Path<String>) -> impl Responder {
    let z = path.into_inner();
    let store = MEMO_STORE.lock().unwrap();

    // clone matching memos so we return owned data
    let filtered: Vec<SendRequest> = store
        .iter()
        .filter(|m| m.zaddr == z)
        .cloned()
        .collect();

    web::Json(filtered)
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    println!("Zcash light client server running on 127.0.0.1:9999");
    HttpServer::new(|| App::new().service(send).service(get_memos))
        .bind("127.0.0.1:9999")?
        .run()
        .await
}
