use axum::{routing::get, Router};

use crate::handlers::health::get_health;

pub fn router() -> Router {
    Router::new()
        .route("/", get(get_health))

}
