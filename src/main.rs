mod routes;
mod handlers;

use std::env;

#[tokio::main]
async fn main() {
    let app = routes::router();
    let startup_string = "NICE YOU STARTED THIS SERVER";
    let fucking_user_url = "0.0.0.0:".to_owned() + &env::var("SERVER_PORT").unwrap_or("3000".to_string());
    let fucking_user_view_url = "127.0.0.1:".to_owned() + &env::var("SERVER_PORT").unwrap_or("3000".to_string());
    println!("{}",startup_string);
    println!("YOU ACCESS THIS URL");
    println!("http://{}/",fucking_user_view_url); 
    let listener = tokio::net::TcpListener::bind(fucking_user_url)
        .await
        .unwrap();

    axum::serve(listener, app).await.unwrap();
}