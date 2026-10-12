// use axum::Router;
use axum::{routing::get, Router};

pub mod health;

pub fn router() -> Router {
    Router::new()
        .route("/", get(running))
        .nest("/health", health::router())
}


async fn running() -> &'static str {
    "Server is running"
}