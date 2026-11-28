use super::State;
use axum::{
    extract::{Path, Request},
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
};
use shared::{
    GetState,
    models::{server::GetServer, server_webhook::ServerWebhook, user::GetPermissionManager},
    response::ApiResponse,
};
use utoipa_axum::{router::OpenApiRouter, routes};

pub type GetServerWebhook = shared::extract::ConsumingExtension<ServerWebhook>;

pub async fn auth(
    state: GetState,
    permissions: GetPermissionManager,
    server: GetServer,
    Path(webhook): Path<Vec<String>>,
    mut req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let webhook = match webhook.get(1).map(|s| s.parse::<uuid::Uuid>()) {
        Some(Ok(id)) => id,
        _ => {
            return Ok(ApiResponse::error("invalid webhook uuid")
                .with_status(StatusCode::BAD_REQUEST)
                .into_response());
        }
    };

    if let Err(err) = permissions.has_server_permission("webhooks.read") {
        return Ok(err.into_response());
    }

    let webhook = ServerWebhook::by_server_uuid_uuid(&state.database, server.uuid, webhook).await;
    let webhook = match webhook {
        Ok(Some(webhook)) => webhook,
        Ok(None) => {
            return Ok(ApiResponse::error("webhook not found")
                .with_status(StatusCode::NOT_FOUND)
                .into_response());
        }
        Err(err) => return Ok(ApiResponse::from(err).into_response()),
    };

    req.extensions_mut().insert(server.0);
    req.extensions_mut().insert(webhook);

    Ok(next.run(req).await)
}

mod get {
    use crate::routes::api::client::servers::_server_::webhooks::_webhook_::GetServerWebhook;
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::{IntoApiObject, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        webhook: shared::models::server_webhook::ApiServerWebhook,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = UNAUTHORIZED, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        (
            "server" = uuid::Uuid,
            description = "The server ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
        (
            "webhook" = uuid::Uuid,
            description = "The webhook ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
    ))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        webhook: GetServerWebhook,
    ) -> ApiResponseResult {
        permissions.has_server_permission("webhooks.read")?;

        ApiResponse::new_serialized(Response {
            webhook: webhook.0.into_api_object(&state, ()).await?,
        })
        .ok()
    }
}

mod patch {
    use crate::routes::api::client::servers::_server_::webhooks::_webhook_::GetServerWebhook;
    use axum::http::StatusCode;
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::{
            UpdatableModel,
            server::{GetServer, GetServerActivityLogger},
            server_webhook::UpdateServerWebhookOptions,
            user::GetPermissionManager,
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    struct Response {}

    #[utoipa::path(patch, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = UNAUTHORIZED, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = BAD_REQUEST, body = ApiError),
    ), params(
        (
            "server" = uuid::Uuid,
            description = "The server ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
        (
            "webhook" = uuid::Uuid,
            description = "The webhook ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
    ), request_body = inline(UpdateServerWebhookOptions))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        _server: GetServer,
        activity_logger: GetServerActivityLogger,
        mut webhook: GetServerWebhook,
        shared::Payload(mut data): shared::Payload<UpdateServerWebhookOptions>,
    ) -> ApiResponseResult {
        permissions.has_server_permission("webhooks.update")?;

        if let Some(url) = &data.url {
            match shared::webhooks::validate_webhook_url(&state.env, url) {
                Ok(validated) => {
                    if webhook.kind == shared::models::server_webhook::ServerWebhookKind::Discord
                        && let Err(err) = shared::webhooks::validate_discord_url(&validated)
                    {
                        return ApiResponse::error(err)
                            .with_status(StatusCode::BAD_REQUEST)
                            .ok();
                    }
                    // Store the normalized URL, as the create route does.
                    data.url = Some(validated.to_string().into());
                }
                Err(err) => {
                    return ApiResponse::error(err)
                        .with_status(StatusCode::BAD_REQUEST)
                        .ok();
                }
            }
        }

        webhook.update(&state, data).await?;

        activity_logger
            .log(
                "server:webhook.update",
                serde_json::json!({
                    "uuid": webhook.uuid,
                    "name": webhook.name,
                }),
            )
            .await;

        ApiResponse::new_serialized(Response {}).ok()
    }
}

mod delete {
    use crate::routes::api::client::servers::_server_::webhooks::_webhook_::GetServerWebhook;
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::{
            DeletableModel,
            server::{GetServer, GetServerActivityLogger},
            user::GetPermissionManager,
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    struct Response {}

    #[utoipa::path(delete, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = UNAUTHORIZED, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        (
            "server" = uuid::Uuid,
            description = "The server ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
        (
            "webhook" = uuid::Uuid,
            description = "The webhook ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
    ))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        _server: GetServer,
        activity_logger: GetServerActivityLogger,
        webhook: GetServerWebhook,
    ) -> ApiResponseResult {
        permissions.has_server_permission("webhooks.delete")?;

        webhook.delete(&state, ()).await?;

        activity_logger
            .log(
                "server:webhook.delete",
                serde_json::json!({
                    "uuid": webhook.uuid,
                    "name": webhook.name,
                }),
            )
            .await;

        ApiResponse::new_serialized(Response {}).ok()
    }
}

mod test {
    use crate::routes::api::client::servers::_server_::webhooks::_webhook_::GetServerWebhook;
    use axum::http::StatusCode;
    use garde::Validate;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{
            server::{GetServer, GetServerActivityLogger},
            server_alert::ServerAlertKind,
            server_webhook::{ServerWebhook, ServerWebhookEvent},
            user::GetPermissionManager,
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Validate, Deserialize)]
    pub struct Payload {
        #[garde(skip)]
        kind: ServerAlertKind,
    }

    #[derive(ToSchema, Serialize)]
    struct Response {
        success: bool,
        status_code: Option<u16>,
        error: Option<String>,
    }

    #[utoipa::path(post, path = "/test", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = UNAUTHORIZED, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        (
            "server" = uuid::Uuid,
            description = "The server ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
        (
            "webhook" = uuid::Uuid,
            description = "The webhook ID",
            example = "123e4567-e89b-12d3-a456-426614174000",
        ),
    ), request_body = inline(Payload))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        server: GetServer,
        activity_logger: GetServerActivityLogger,
        webhook: GetServerWebhook,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        if let Err(errors) = shared::utils::validate_data(&data) {
            return ApiResponse::new_serialized(ApiError::new_strings_value(errors))
                .with_status(StatusCode::BAD_REQUEST)
                .ok();
        }

        permissions.has_server_permission("webhooks.update")?;

        let event = match data.kind {
            ServerAlertKind::Crashed => ServerWebhookEvent::ServerCrashed,
            ServerAlertKind::Offline => ServerWebhookEvent::ServerOffline,
            ServerAlertKind::Recovered => ServerWebhookEvent::ServerRecovered,
        };

        // A test must only go to a webhook that would receive the real
        // alert: disabled webhooks, and webhooks not subscribed to this
        // kind's event, get a clear error and nothing is sent.
        if !webhook.enabled {
            return ApiResponse::error(format!(
                "webhook '{}' is disabled — enable it before sending a test alert",
                webhook.name
            ))
            .with_status(StatusCode::BAD_REQUEST)
            .ok();
        }

        if !webhook.events.contains(&event) {
            return ApiResponse::error(format!(
                "webhook '{}' is not subscribed to {} — add that event before sending a test alert",
                webhook.name,
                event.as_str()
            ))
            .with_status(StatusCode::BAD_REQUEST)
            .ok();
        }

        // Reuses the real dispatch path (Discord embed / generic signed
        // JSON + HMAC in `shared::webhooks::dispatch_webhook`); only the
        // payload is a marked test one.
        let payload = shared::webhooks::WebhookPayload::test_payload(&server.0, data.kind);
        let outcome = shared::webhooks::dispatch_webhook(&state, &webhook.0, &payload).await;

        // Record the delivery on the webhook row, exactly as real alert
        // deliveries are recorded (`last_triggered_at`, `failure_count`).
        if let Err(err) =
            ServerWebhook::record_delivery(&state.database, webhook.uuid, outcome.successful).await
        {
            tracing::warn!(
                webhook = %webhook.uuid,
                "failed to record test webhook delivery: {err:#?}"
            );
        }

        // And in the server activity log, so the test shows up instead of
        // vanishing silently. Deliberately no `ServerAlert` row: a test is
        // not a crash/outage, and a fake row would pollute the alert
        // history and the admin notifications log.
        activity_logger
            .log(
                "server:webhook.test",
                serde_json::json!({
                    "uuid": webhook.uuid,
                    "name": webhook.name,
                    "kind": data.kind,
                    "event": event.as_str(),
                    "test": true,
                    "successful": outcome.successful,
                    "status": outcome.status,
                    "error": outcome.error,
                }),
            )
            .await;

        ApiResponse::new_serialized(Response {
            success: outcome.successful,
            status_code: outcome.status,
            error: outcome.error,
        })
        .ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .routes(routes!(get::route))
        .routes(routes!(patch::route))
        .routes(routes!(delete::route))
        .routes(routes!(test::route))
        .route_layer(axum::middleware::from_fn_with_state(state.clone(), auth))
        .with_state(state.clone())
}
