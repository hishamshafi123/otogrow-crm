import { gql } from '@apollo/client';

export const GET_DELIVERY_STUDIO_WORKSPACE = gql`
  query DeliveryStudioWorkspace($companyId: String, $projectId: String) {
    deliveryStudioWorkspace(companyId: $companyId, projectId: $projectId)
  }
`;

export const GET_DELIVERY_STUDIO_HOOK_PROJECT = gql`
  query DeliveryStudioHookProject($assetId: String!) {
    deliveryStudioHookProject(assetId: $assetId)
  }
`;

export const GET_DELIVERY_STUDIO_AGENT_CAPABILITIES = gql`
  query DeliveryStudioAgentCapabilities {
    deliveryStudioAgentCapabilities
  }
`;

export const SAVE_DELIVERY_STUDIO_PROVIDER_CONFIG = gql`
  mutation SaveDeliveryStudioProviderConfig($input: JSON!) {
    saveDeliveryStudioProviderConfig(input: $input)
  }
`;

export const TEST_DELIVERY_STUDIO_PROVIDER_KEY = gql`
  mutation TestDeliveryStudioProviderKey($provider: String!, $apiKey: String) {
    testDeliveryStudioProviderKey(provider: $provider, apiKey: $apiKey)
  }
`;

export const UPSERT_DELIVERY_STUDIO_PRESET = gql`
  mutation UpsertDeliveryStudioPreset($input: JSON!) {
    upsertDeliveryStudioPreset(input: $input)
  }
`;

export const ARCHIVE_DELIVERY_STUDIO_PRESET = gql`
  mutation ArchiveDeliveryStudioPreset($id: String!) {
    archiveDeliveryStudioPreset(id: $id)
  }
`;

export const CLEAR_DELIVERY_STUDIO_PRESET_IMAGE = gql`
  mutation ClearDeliveryStudioPresetImage($presetId: String!) {
    clearDeliveryStudioPresetImage(presetId: $presetId)
  }
`;

export const ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO = gql`
  mutation ArchiveDeliveryStudioReferenceVideo($id: String!) {
    archiveDeliveryStudioReferenceVideo(id: $id)
  }
`;

export const UPDATE_DELIVERY_STUDIO_REFERENCE_VIDEO = gql`
  mutation UpdateDeliveryStudioReferenceVideo($input: JSON!) {
    updateDeliveryStudioReferenceVideo(input: $input)
  }
`;

export const TRIM_DELIVERY_STUDIO_REFERENCE_VIDEO = gql`
  mutation TrimDeliveryStudioReferenceVideo($input: JSON!) {
    trimDeliveryStudioReferenceVideo(input: $input)
  }
`;

export const UPSERT_DELIVERY_STUDIO_PRODUCT_KIT = gql`
  mutation UpsertDeliveryStudioProductKit($input: JSON!) {
    upsertDeliveryStudioProductKit(input: $input)
  }
`;

export const REMOVE_DELIVERY_STUDIO_PRODUCT_KIT_ASSET = gql`
  mutation RemoveDeliveryStudioProductKitAsset(
    $productKitId: String!
    $assetId: String!
  ) {
    removeDeliveryStudioProductKitAsset(
      productKitId: $productKitId
      assetId: $assetId
    )
  }
`;

export const ARCHIVE_DELIVERY_STUDIO_PRODUCT_KIT = gql`
  mutation ArchiveDeliveryStudioProductKit($id: String!) {
    archiveDeliveryStudioProductKit(id: $id)
  }
`;

export const GENERATE_DELIVERY_STUDIO_CHARACTER_SHEET = gql`
  mutation GenerateDeliveryStudioCharacterSheet($input: JSON!) {
    generateDeliveryStudioCharacterSheet(input: $input)
  }
`;

export const GENERATE_DELIVERY_STUDIO_VIDEO = gql`
  mutation GenerateDeliveryStudioVideo($input: JSON!) {
    generateDeliveryStudioVideo(input: $input)
  }
`;

export const BATCH_GENERATE_DELIVERY_STUDIO_VIDEOS = gql`
  mutation BatchGenerateDeliveryStudioVideos($input: JSON!) {
    batchGenerateDeliveryStudioVideos(input: $input)
  }
`;

export const RETRY_DELIVERY_STUDIO_JOB = gql`
  mutation RetryDeliveryStudioJob($jobId: String!, $routingMode: String) {
    retryDeliveryStudioJob(jobId: $jobId, routingMode: $routingMode)
  }
`;

export const CANCEL_DELIVERY_STUDIO_JOB = gql`
  mutation CancelDeliveryStudioJob($jobId: String!) {
    cancelDeliveryStudioJob(jobId: $jobId)
  }
`;

export const DELETE_DELIVERY_STUDIO_JOB = gql`
  mutation DeleteDeliveryStudioJob($jobId: String!) {
    deleteDeliveryStudioJob(jobId: $jobId)
  }
`;

export const SET_DELIVERY_STUDIO_ASSET_APPROVED = gql`
  mutation SetDeliveryStudioAssetApproved(
    $assetId: String!
    $approved: Boolean!
  ) {
    setDeliveryStudioAssetApproved(assetId: $assetId, approved: $approved)
  }
`;

export const UPDATE_DELIVERY_STUDIO_ASSET = gql`
  mutation UpdateDeliveryStudioAsset($input: JSON!) {
    updateDeliveryStudioAsset(input: $input)
  }
`;

export const ARCHIVE_DELIVERY_STUDIO_ASSET = gql`
  mutation ArchiveDeliveryStudioAsset($assetId: String!) {
    archiveDeliveryStudioAsset(assetId: $assetId)
  }
`;

export const SUGGEST_DELIVERY_STUDIO_VIDEO_HOOKS = gql`
  mutation SuggestDeliveryStudioVideoHooks($input: JSON!) {
    suggestDeliveryStudioVideoHooks(input: $input)
  }
`;

export const RENDER_DELIVERY_STUDIO_VIDEO_HOOKS = gql`
  mutation RenderDeliveryStudioVideoHooks($input: JSON!) {
    renderDeliveryStudioVideoHooks(input: $input)
  }
`;

export const GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS = gql`
  query DeliveryStudioClientDriveFolders(
    $companyId: String!
    $search: String
    $rootFolderId: String
    $folderId: String
    $projectId: String
  ) {
    deliveryStudioClientDriveFolders(
      companyId: $companyId
      search: $search
      rootFolderId: $rootFolderId
      folderId: $folderId
      projectId: $projectId
    )
  }
`;

export const LINK_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDER = gql`
  mutation LinkDeliveryStudioClientDriveFolder($input: JSON!) {
    linkDeliveryStudioClientDriveFolder(input: $input)
  }
`;

export const REMOVE_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDER = gql`
  mutation RemoveDeliveryStudioClientDriveFolder($input: JSON!) {
    removeDeliveryStudioClientDriveFolder(input: $input)
  }
`;

export const IMPORT_DELIVERY_STUDIO_PRODUCT_FROM_URL = gql`
  mutation ImportDeliveryStudioProductFromUrl($input: JSON!) {
    importDeliveryStudioProductFromUrl(input: $input)
  }
`;

export const IMPORT_DELIVERY_STUDIO_PRODUCTS_FROM_URLS = gql`
  mutation ImportDeliveryStudioProductsFromUrls($input: JSON!) {
    importDeliveryStudioProductsFromUrls(input: $input)
  }
`;

export const UPDATE_DELIVERY_STUDIO_PRODUCT_ASSETS = gql`
  mutation UpdateDeliveryStudioProductAssets($input: JSON!) {
    updateDeliveryStudioProductAssets(input: $input)
  }
`;

export const SAVE_DELIVERY_STUDIO_VIDEO_TO_DRIVE = gql`
  mutation SaveDeliveryStudioVideoToDrive($input: JSON!) {
    saveDeliveryStudioVideoToDrive(input: $input)
  }
`;

export const SAVE_DELIVERY_STUDIO_HOOK_DEFAULT = gql`
  mutation SaveDeliveryStudioHookDefault($input: JSON!) {
    saveDeliveryStudioHookDefault(input: $input)
  }
`;

export const ANALYZE_DELIVERY_STUDIO_VIDEO_PROMPT = gql`
  mutation AnalyzeDeliveryStudioVideoPrompt($input: JSON!) {
    analyzeDeliveryStudioVideoPrompt(input: $input)
  }
`;

export const REFINE_DELIVERY_STUDIO_VIDEO_PROMPT = gql`
  mutation RefineDeliveryStudioVideoPrompt($input: JSON!) {
    refineDeliveryStudioVideoPrompt(input: $input)
  }
`;

export const GET_DELIVERY_STUDIO_MY_CREDITS = gql`
  query DeliveryStudioMyCredits {
    deliveryStudioMyCredits
  }
`;

export const GET_DELIVERY_STUDIO_ADMIN_CREDITS_OVERVIEW = gql`
  query DeliveryStudioAdminCreditsOverview {
    deliveryStudioAdminCreditsOverview
  }
`;

export const ADMIN_ADJUST_DELIVERY_STUDIO_CREDITS = gql`
  mutation AdminAdjustDeliveryStudioCredits($input: JSON!) {
    adminAdjustDeliveryStudioCredits(input: $input)
  }
`;

export const GET_DELIVERY_STUDIO_FONTS = gql`
  query DeliveryStudioFonts($search: String) {
    deliveryStudioFonts(search: $search)
  }
`;

export const INSTALL_DELIVERY_STUDIO_GOOGLE_FONT = gql`
  mutation InstallDeliveryStudioGoogleFont($input: JSON!) {
    installDeliveryStudioGoogleFont(input: $input)
  }
`;

export const SET_DEFAULT_DELIVERY_STUDIO_FONT = gql`
  mutation SetDefaultDeliveryStudioFont($fontId: String!) {
    setDefaultDeliveryStudioFont(fontId: $fontId)
  }
`;

export const ARCHIVE_DELIVERY_STUDIO_FONT = gql`
  mutation ArchiveDeliveryStudioFont($fontId: String!) {
    archiveDeliveryStudioFont(fontId: $fontId)
  }
`;

export const REMOVE_DELIVERY_STUDIO_BRAND_LOGO = gql`
  mutation RemoveDeliveryStudioBrandLogo($companyId: String!) {
    removeDeliveryStudioBrandLogo(companyId: $companyId)
  }
`;

export const DRAFT_DELIVERY_STUDIO_END_SCREEN_PROMPT = gql`
  mutation DraftDeliveryStudioEndScreenPrompt($input: JSON!) {
    draftDeliveryStudioEndScreenPrompt(input: $input)
  }
`;

export const GENERATE_DELIVERY_STUDIO_END_SCREEN_VIDEO = gql`
  mutation GenerateDeliveryStudioEndScreenVideo($input: JSON!) {
    generateDeliveryStudioEndScreenVideo(input: $input)
  }
`;

export const GENERATE_DELIVERY_STUDIO_END_SCREEN_IMAGE = gql`
  mutation GenerateDeliveryStudioEndScreenImage($input: JSON!) {
    generateDeliveryStudioEndScreenImage(input: $input)
  }
`;

export const ANIMATE_DELIVERY_STUDIO_END_SCREEN = gql`
  mutation AnimateDeliveryStudioEndScreen($input: JSON!) {
    animateDeliveryStudioEndScreen(input: $input)
  }
`;

export const APPEND_DELIVERY_STUDIO_END_SCREEN_TO_VIDEO = gql`
  mutation AppendDeliveryStudioEndScreenToVideo($input: JSON!) {
    appendDeliveryStudioEndScreenToVideo(input: $input)
  }
`;

export const CREATE_DELIVERY_STUDIO_AUTOMATED_AVATAR = gql`
  mutation CreateDeliveryStudioAutomatedAvatar($input: JSON!) {
    createDeliveryStudioAutomatedAvatar(input: $input)
  }
`;

export const CREATE_DELIVERY_STUDIO_AUTOMATED_ENVIRONMENT = gql`
  mutation CreateDeliveryStudioAutomatedEnvironment($input: JSON!) {
    createDeliveryStudioAutomatedEnvironment(input: $input)
  }
`;
