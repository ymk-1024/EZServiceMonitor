use axum::Router;

pub mod health;

pub fn router() -> Router {
    Router::new()
        .nest("/health", health::router())
}