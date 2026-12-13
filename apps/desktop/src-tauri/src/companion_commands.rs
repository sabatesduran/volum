use tauri::State;
use volum_server::companion::{CompanionController, CompanionPairingInfo, CompanionStatus};

#[tauri::command]
pub async fn get_companion_status(
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    Ok(controller.status().await)
}

#[tauri::command]
pub async fn set_companion_enabled(
    enabled: bool,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.set_enabled(enabled).await
}

#[tauri::command]
pub async fn set_companion_organization_writes(
    enabled: bool,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.set_organization_writes(enabled).await
}

#[tauri::command]
pub async fn set_companion_photo_uploads(
    enabled: bool,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.set_photo_uploads(enabled).await
}

#[tauri::command]
pub async fn set_companion_share_nurb(
    enabled: bool,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.set_share_nurb(enabled).await
}

#[tauri::command]
pub async fn set_companion_network(
    mode: String,
    bind_address: Option<String>,
    public_url: Option<String>,
    tailnet_hostname: Option<String>,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller
        .set_network(&mode, bind_address, public_url, tailnet_hostname)
        .await
}

#[tauri::command]
pub async fn begin_companion_tailnet_sign_in(
    hostname: Option<String>,
    auth_key: Option<String>,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.begin_tailnet_sign_in(hostname, auth_key).await
}

#[tauri::command]
pub async fn sign_out_companion_tailnet(
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.sign_out_tailnet().await
}

#[tauri::command]
pub async fn create_companion_pairing(
    controller: State<'_, CompanionController>,
) -> Result<CompanionPairingInfo, String> {
    controller.create_pairing().await
}

#[tauri::command]
pub async fn revoke_companion_device(
    device_id: String,
    controller: State<'_, CompanionController>,
) -> Result<CompanionStatus, String> {
    controller.revoke_device(&device_id).await
}
