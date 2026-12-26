require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH || '.env.local' });

const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { startCampaignSchedule } = require('./shared/campaign-schedule');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const os = require('node:os');
const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const dns = require('node:dns').promises;
const { promisify } = require('node:util');
const multer = require('multer');
const sharp = require('sharp');
const QRCode = require('qrcode');

const { all, closeDatabase, get, nowIso, openDatabase, run, withTransaction } = require('./db');
const { seedDatabase } = require('./seed');
const { registerGoogleLogin } = require('./google-login');
const { createSafeFetch } = require('./safe-fetch');
const { createDeviceAuth } = require('./device-auth');
const { createAccessLinks } = require('./access-links');
const { createBuildWorker } = require('./android-build-worker');
const { createTecRedesClient } = require('./tecredes-client');
const { TECHPLAY_MODULES, techPlayModule, techPlayModulePublic } = require('./techplay-modules');
const { FRAME_LAYOUTS, frameLayout, normalizeFrameConfig, gridFrameZones } = require('./frame-layouts');
const { createTikTokMetadataResolver } = require('./tiktok-metadata');
const { createPasswordResetMailer } = require('./password-reset-email');
const { serveAppBundle, appBundle } = require('./app-bundle');
const { createAssetDelivery } = require('./asset-delivery');
const sendStyles = createAssetDelivery();
const { normalizeSchedule, parseSchedule } = require('./item-schedule');
const { TAB_SESSION_HEADER, requestTabId, bindTabSession, clearTabSession, id, clean, email, slugify, publicUser, fail, ok, isActiveDate, parseOptionalDate, normalizeBooleanFlag, requestIpAddress, connectionStatus, addConnectionStatus, normalizeDrivePlaylistPlaybackMode, normalizeDriveItemsPerTurn, STATUS, CONNECTION_WINDOW_MS } = require('./shared/http');
const { normalizeDomainHostname, normalizeOrganizationDomainType, platformDomainSuffix, RESERVED_PLATFORM_SUBDOMAINS, MULTI_LABEL_PUBLIC_SUFFIXES, isApexOrganizationDomain, isPlatformManagedSubdomain, isReservedPlatformSubdomain, domainHostnameMatchesType, normalizeDnsHostname, platformCnameTarget } = require('./shared/domains');
const { NEWS_TEMPLATES, NEWS_CREATION_TEMPLATES, NEWS_MONTHS, isVerticalNewsTemplate, newsTemplateFamily, newsRenderDimensions } = require('./shared/news-templates');
const { MEDIA_ROOT, execFileAsync, mediaStoragePath, isRemoteMediaAsset, mediaExtension, mediaTypeForMime, mediaUploadExtension, sha256File, isWithinFullHd, readVideoMetadata, cleanupStaleMediaUploads } = require('./shared/media-files');
const { AUDIT_ACTION_GROUPS, audit, requireAuth, validateSession, requireRole, tenantId, organizationId, sessionOrganization, isSuspendedOrganizationAccess, suspendedOrganizationResponse, requireActiveOrganization, requireTenant, requireOrganizationRole, requireTenantOrganizationAdmin, requirePermission, requireManageableOrganization, requireManageableOrganizationAdmin } = require('./shared/access-control');
const { terminalPreviewFields, terminalPreviewTimingFields, attachTerminalFramePreviews, getCustomer, getLicense, customerSummary, playerState, ACTIVATION_TTL_MS, createActivation, getLicenseDetail, getTerminalDetail, deactivateTerminalRecord, reactivateTerminalRecord, replaceTerminalDevice } = require('./shared/terminals');

const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const resolveTikTokMetadata = createTikTokMetadataResolver();

// Em produção um segredo conhecido permitiria forjar sessões.
function sessionSecret(options) {
  const secret = options.sessionSecret || process.env.TECHPLAY_SESSION_SECRET || '';
  if (process.env.NODE_ENV === 'production' && (secret.length < 16 || secret === 'local-development-secret-change-me')) {
    throw new Error('Defina TECHPLAY_SESSION_SECRET com um valor aleatório de pelo menos 16 caracteres.');
  }
  return secret || 'techplay-local-only';
}

async function createApp(options = {}) {
  const configured = (value, fallback) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
  const storageQuotaBytes = configured(options.storageQuotaBytes ?? process.env.TECPLAY_STORAGE_QUOTA_BYTES, 500 * 1024 * 1024);
  const rssMaxBytes = configured(options.rssMaxBytes ?? process.env.TECPLAY_RSS_MAX_BYTES, 2 * 1024 * 1024);
  const rssConcurrency = configured(options.rssConcurrency ?? process.env.TECPLAY_RSS_CONCURRENCY, 4);
  const uploadTempTtlMs = configured(options.uploadTempTtlMs ?? process.env.TECPLAY_UPLOAD_TEMP_TTL_MS, 24 * 60 * 60 * 1000);
  // Acesso das rotas em src/routes às variáveis internas (lidas no momento do uso, como antes).
  const routeContext = {
    get AUDIT_ACTION_GROUPS() { return AUDIT_ACTION_GROUPS; },
    get CARD_CORNERS() { return CARD_CORNERS; },
    get CONNECTION_WINDOW_MS() { return CONNECTION_WINDOW_MS; },
    get DEFAULT_STUDIO_PRIMARY() { return DEFAULT_STUDIO_PRIMARY; },
    get FRAME_LAYOUTS() { return FRAME_LAYOUTS; },
    get LOGIN_LAYOUTS() { return LOGIN_LAYOUTS; },
    get LOGO_SIZES() { return LOGO_SIZES; },
    get MEDIA_ROOT() { return MEDIA_ROOT; },
    get organizationStorageQuota() { return organizationStorageQuota; },
    get setOrganizationStorageQuota() { return setOrganizationStorageQuota; },
    get rssMaxBytes() { return rssMaxBytes; },
    get withRssConcurrency() { return withRssConcurrency; },
    get uploadTempTtlMs() { return uploadTempTtlMs; },
    get NEWS_CREATION_TEMPLATES() { return NEWS_CREATION_TEMPLATES; },
    get NEWS_MONTHS() { return NEWS_MONTHS; },
    get NEWS_TEMPLATES() { return NEWS_TEMPLATES; },
    get PASSWORD_RESET_TTL_MS() { return PASSWORD_RESET_TTL_MS; },
    get PORT() { return PORT; },
    get PUBLIC_DIR() { return PUBLIC_DIR; },
    get QRCode() { return QRCode; },
    get RESERVED_PLATFORM_SUBDOMAINS() { return RESERVED_PLATFORM_SUBDOMAINS; },
    get TECHPLAY_MODULES() { return TECHPLAY_MODULES; },
    get ZONE_FITS() { return ZONE_FITS; },
    get __dirname() { return __dirname; },
    get accessLinks() { return accessLinks; },
    get activationLimit() { return activationLimit; },
    get addConnectionStatus() { return addConnectionStatus; },
    get addMediaAssetToPlaylist() { return addMediaAssetToPlaylist; },
    get adminOrganizationBranding() { return adminOrganizationBranding; },
    get adminStudioBranding() { return adminStudioBranding; },
    get all() { return all; },
    get analyticsForOrganization() { return analyticsForOrganization; },
    get advertisingCapacityForOrganization() { return advertisingCapacityForOrganization; },
    get analyzeTenantLogo() { return analyzeTenantLogo; },
    get app() { return app; },
    get applyLogoSource() { return applyLogoSource; },
    get assignTerminalPlaylist() { return assignTerminalPlaylist; },
    get attachPlaylistGrouping() { return attachPlaylistGrouping; },
    get attachTecRedesDriveSourceToPlaylist() { return attachTecRedesDriveSourceToPlaylist; },
    get audit() { return audit; },
    get bcrypt() { return bcrypt; },
    get brandingSiteTitle() { return brandingSiteTitle; },
    get buildCreationLock() { return buildCreationLock; }, set buildCreationLock(value) { buildCreationLock = value; },
    get buildMatchesProfile() { return buildMatchesProfile; },
    get buildSnapshotKeys() { return buildSnapshotKeys; },
    get clean() { return clean; },
    get clearTabSession() { return clearTabSession; },
    get composeDerivedIcon() { return composeDerivedIcon; },
    get createActivation() { return createActivation; },
    get createMediaFolder() { return createMediaFolder; },
    get createNews() { return createNews; },
    get createNewsQrCode() { return createNewsQrCode; },
    get createPlaylistForOrganization() { return createPlaylistForOrganization; },
    get crypto() { return crypto; },
    get currencyFetch() { return currencyFetch; },
    get currencyRateCache() { return currencyRateCache; },
    get currentPlaylistPrefix() { return currentPlaylistPrefix; },
    get customerSummary() { return customerSummary; },
    get db() { return db; },
    get deactivateTerminalRecord() { return deactivateTerminalRecord; },
    get defaultApkAvailable() { return defaultApkAvailable; },
    get defaultApkPath() { return defaultApkPath; },
    get deleteMediaAsset() { return deleteMediaAsset; },
    get deleteMediaFolder() { return deleteMediaFolder; },
    get deletePlaylistForOrganization() { return deletePlaylistForOrganization; },
    get deletePlaylistGrouping() { return deletePlaylistGrouping; },
    get deleteTerminalGroup() { return deleteTerminalGroup; },
    get detachTecRedesDriveSourceFromPlaylist() { return detachTecRedesDriveSourceFromPlaylist; },
    get deviceAuth() { return deviceAuth; },
    get domainHostnameMatchesType() { return domainHostnameMatchesType; },
    get domainHttpsFetch() { return domainHttpsFetch; },
    get downloadNewsImageAsset() { return downloadNewsImageAsset; },
    get driveError() { return driveError; },
    get driveManager() { return driveManager; },
    get drivePlaylistModes() { return drivePlaylistModes; },
    get driveSourcePublic() { return driveSourcePublic; },
    get driveThumbnailCache() { return driveThumbnailCache; },
    get driveThumbnailPending() { return driveThumbnailPending; },
    get driveViewer() { return driveViewer; },
    get duplicateMediaAsset() { return duplicateMediaAsset; },
    get duplicatePlaylistForOrganization() { return duplicatePlaylistForOrganization; },
    get duplicatePlaylistGrouping() { return duplicatePlaylistGrouping; },
    get email() { return email; },
    get emptyMediaLibrary() { return emptyMediaLibrary; },
    get endTrialLicenses() { return endTrialLicenses; },
    get ensureNewsRenderedAsset() { return ensureNewsRenderedAsset; },
    get ensureOrganizationBranding() { return ensureOrganizationBranding; },
    get ensureWhiteLabelProfile() { return ensureWhiteLabelProfile; },
    get externalContentCache() { return externalContentCache; },
    get externalContentPending() { return externalContentPending; },
    get externalFetch() { return externalFetch; },
    get externalPreviewImageCache() { return externalPreviewImageCache; },
    get externalPreviewImagePending() { return externalPreviewImagePending; },
    get fail() { return fail; },
    get failMediaUpload() { return failMediaUpload; },
    get fetchExternalText() { return fetchExternalText; },
    get findPasswordReset() { return findPasswordReset; },
    get findTecRedesDriveFile() { return findTecRedesDriveFile; },
    get fontScaleField() { return fontScaleField; },
    get footerLogoAsset() { return footerLogoAsset; },
    get fs() { return fs; },
    get get() { return get; },
    get getAdminDomainOrganization() { return getAdminDomainOrganization; },
    get getCustomer() { return getCustomer; },
    get getLicense() { return getLicense; },
    get getLicenseDetail() { return getLicenseDetail; },
    get getTerminalDetail() { return getTerminalDetail; },
    get id() { return id; },
    get importMediaAssetToOrganization() { return importMediaAssetToOrganization; },
    get importTecRedesDriveFile() { return importTecRedesDriveFile; },
    get isActiveDate() { return isActiveDate; },
    get isApexOrganizationDomain() { return isApexOrganizationDomain; },
    get isPlatformManagedSubdomain() { return isPlatformManagedSubdomain; },
    get isRemoteMediaAsset() { return isRemoteMediaAsset; },
    get isReservedPlatformSubdomain() { return isReservedPlatformSubdomain; },
    get isSuspendedOrganizationAccess() { return isSuspendedOrganizationAccess; },
    get isVerticalNewsTemplate() { return isVerticalNewsTemplate; },
    get loadExternalPreviewImage() { return loadExternalPreviewImage; },
    get loadExternalSourceContent() { return loadExternalSourceContent; },
    get loadTecRedesDriveSources() { return loadTecRedesDriveSources; },
    get mediaAssetsByIds() { return mediaAssetsByIds; },
    get mediaExtension() { return mediaExtension; },
    get mediaFolders() { return mediaFolders; },
    get mediaPublic() { return mediaPublic; },
    get mediaRows() { return mediaRows; },
    get mediaStoragePath() { return mediaStoragePath; },
    get mediaThumbnailCache() { return mediaThumbnailCache; },
    get mediaThumbnailPending() { return mediaThumbnailPending; },
    get mediaTypeForMime() { return mediaTypeForMime; },
    get mediaUpload() { return mediaUpload; },
    get mediaUploadCleanup() { return mediaUploadCleanup; },
    get mediaUploadExtension() { return mediaUploadExtension; },
    get moduleResourceConfig() { return moduleResourceConfig; },
    get moveMediaAsset() { return moveMediaAsset; },
    get newsData() { return newsData; },
    get newsEditorData() { return newsEditorData; },
    get newsLogoUpload() { return newsLogoUpload; },
    get newsRenderDimensions() { return newsRenderDimensions; },
    get newsRenderRepairLocks() { return newsRenderRepairLocks; },
    get newsTemplateFamily() { return newsTemplateFamily; },
    get normalizeBooleanFlag() { return normalizeBooleanFlag; },
    get normalizeDnsHostname() { return normalizeDnsHostname; },
    get normalizeDomainHostname() { return normalizeDomainHostname; },
    get normalizeDriveItemsPerTurn() { return normalizeDriveItemsPerTurn; },
    get normalizeDrivePlaylistPlaybackMode() { return normalizeDrivePlaylistPlaybackMode; },
    get normalizeFrameConfig() { return normalizeFrameConfig; },
    get gridFrameZones() { return gridFrameZones; },
    get normalizeOrganizationDomainType() { return normalizeOrganizationDomainType; },
    get normalizePlaybackMode() { return normalizePlaybackMode; },
    get normalizeSchedule() { return normalizeSchedule; },
    get nowIso() { return nowIso; },
    get ok() { return ok; },
    get options() { return options; },
    get organizationAccountRootId() { return organizationAccountRootId; },
    get organizationBrandingActivePath() { return organizationBrandingActivePath; },
    get organizationBrandingAssetPath() { return organizationBrandingAssetPath; },
    get organizationBrandingRoot() { return organizationBrandingRoot; },
    get organizationExists() { return organizationExists; },
    get organizationId() { return organizationId; },
    get organizationPathMiddleware() { return organizationPathMiddleware; },
    get parseModuleConfig() { return parseModuleConfig; },
    get parseOptionalDate() { return parseOptionalDate; },
    get parseSchedule() { return parseSchedule; },
    get parseZoneFit() { return parseZoneFit; },
    get parseZonePositions() { return parseZonePositions; },
    get passwordResetAssetPath() { return passwordResetAssetPath; },
    get passwordResetBrandContext() { return passwordResetBrandContext; },
    get passwordResetMailer() { return passwordResetMailer; },
    get passwordResetOrigin() { return passwordResetOrigin; },
    get passwordResetTokenHash() { return passwordResetTokenHash; },
    get path() { return path; },
    get platformCnameTarget() { return platformCnameTarget; },
    get platformCompanyAccessCatalog() { return platformCompanyAccessCatalog; },
    get platformCustomerOrganization() { return platformCustomerOrganization; },
    get platformDomainSuffix() { return platformDomainSuffix; },
    get platformSubdomainAvailability() { return platformSubdomainAvailability; },
    get playbackReport() { return playbackReport; },
    get playerFrameFooter() { return playerFrameFooter; },
    get playerState() { return playerState; },
    get playlistDetail() { return playlistDetail; },
    get listPlayableGroupingResources() { return listPlayableGroupingResources; },
    get playlistGroupingRows() { return playlistGroupingRows; },
    get playlistManager() { return playlistManager; },
    get playlistRows() { return playlistRows; },
    get playlistTargetZoneId() { return playlistTargetZoneId; },
    get playlistViewer() { return playlistViewer; },
    get proxyTecRedesDriveMedia() { return proxyTecRedesDriveMedia; },
    get proxyTecRedesDriveThumbnail() { return proxyTecRedesDriveThumbnail; },
    get publicBuildErrorSummary() { return publicBuildErrorSummary; },
    get publicNews() { return publicNews; },
    get publicOrganizationBranding() { return publicOrganizationBranding; },
    get publicOrganizationDomain() { return publicOrganizationDomain; },
    get publicStudioBranding() { return publicStudioBranding; },
    get publicUser() { return publicUser; },
    get queueTenantAndroidBuild() { return queueTenantAndroidBuild; },
    get radioDirectoryCache() { return radioDirectoryCache; },
    get reactivateTerminalRecord() { return reactivateTerminalRecord; },
    get readVideoMetadata() { return readVideoMetadata; },
    get reconcileTecRedesDriveSourcePlaylists() { return reconcileTecRedesDriveSourcePlaylists; },
    get recordPlayback() { return recordPlayback; },
    get recordPlaybackBatch() { return recordPlaybackBatch; },
    get refreshPlatformManagedOrganizationDomain() { return refreshPlatformManagedOrganizationDomain; },
    get refreshWeatherResource() { return refreshWeatherResource; },
    get regenerateColorDependentDerived() { return regenerateColorDependentDerived; },
    get registrationLock() { return registrationLock; }, set registrationLock(value) { registrationLock = value; },
    get repairNewsRows() { return repairNewsRows; },
    get replaceDeviceHandler() { return replaceDeviceHandler; },
    get replaceMediaAssetFile() { return replaceMediaAssetFile; },
    get reportBoundary() { return reportBoundary; },
    get requestIpAddress() { return requestIpAddress; },
    get requestedFaviconSize() { return requestedFaviconSize; },
    get requestedStudioSystemPalette() { return requestedStudioSystemPalette; },
    get requireAuth() { return requireAuth; },
    get requireActiveOrganization() { return requireActiveOrganization; },
    get requireCompanyBrandingAdmin() { return requireCompanyBrandingAdmin; },
    get requireManageableOrganization() { return requireManageableOrganization; },
    get requireManageableOrganizationAdmin() { return requireManageableOrganizationAdmin; },
    get requireOrganizationRole() { return requireOrganizationRole; },
    get requireOwnOrganizationBranding() { return requireOwnOrganizationBranding; },
    get requirePermission() { return requirePermission; },
    get requireRole() { return requireRole; },
    get validateSession() { return validateSession; },
    get requireTenant() { return requireTenant; },
    get requireTenantOrganizationAdmin() { return requireCompanyBrandingAdmin; },
    get resolveCname() { return resolveCname; },
    get resolveIpv4() { return resolveIpv4; },
    get resolveIpv6() { return resolveIpv6; },
    get companyDirectoryAvatars() { return companyDirectoryAvatars; },
    get resolveOrganizationBranding() { return resolveOrganizationBranding; },
    get resolveTikTokMetadata() { return resolveTikTokMetadata; },
    get restoreTenantWhiteLabel() { return restoreTenantWhiteLabel; },
    get run() { return run; },
    get safeStudioColor() { return safeStudioColor; },
    get saveItemSchedule() { return saveItemSchedule; },
    get saveLoginTexts() { return saveLoginTexts; },
    get saveMediaAssetSchedule() { return saveMediaAssetSchedule; },
    get saveMediaUploads() { return saveMediaUploads; },
    get importMediaFromUrl() { return importMediaFromUrl; },
    get saveOrganizationBrandingInheritance() { return saveOrganizationBrandingInheritance; },
    get saveOrganizationLoginBackground() { return saveOrganizationLoginBackground; },
    get saveOrganizationLoginBackgroundConfig() { return saveOrganizationLoginBackgroundConfig; },
    get savePlaylistEntrySchedule() { return savePlaylistEntrySchedule; },
    get savePlaylistGrouping() { return savePlaylistGrouping; },
    get savePlaylistItemSchedule() { return savePlaylistItemSchedule; },
    get saveStudioLoginBackground() { return saveStudioLoginBackground; },
    get saveStudioLoginBackgroundConfig() { return saveStudioLoginBackgroundConfig; },
    get saveTerminalGroup() { return saveTerminalGroup; },
    get saveTerminalLocation() { return saveTerminalLocation; },
    get renameTerminal() { return renameTerminal; },
    get saveZoneFit() { return saveZoneFit; },
    get addSpatialBlock() { return addSpatialBlock; },
    get removeSpatialBlock() { return removeSpatialBlock; },
    get sendAccessLink() { return sendAccessLink; },
    get sendMediaThumbnail() { return sendMediaThumbnail; },
    get sendOrganizationBrandingAsset() { return sendOrganizationBrandingAsset; },
    get serializeBuildCreation() { return serializeBuildCreation; },
    get sessionOrganization() { return sessionOrganization; },
    get resolveLoginSession() { return resolveLoginSession; },
    get sha256File() { return sha256File; },
    get sharp() { return sharp; },
    get slugify() { return slugify; },
    get studioBrandingActivePath() { return studioBrandingActivePath; },
    get studioBrandingAssetPath() { return studioBrandingAssetPath; },
    get studioBrandingBackgroundUpload() { return studioBrandingBackgroundUpload; },
    get studioBrandingRoot() { return studioBrandingRoot; },
    get studioBrandingUpload() { return studioBrandingUpload; },
    get studioPrimaryOrDefault() { return studioPrimaryOrDefault; },
    get studioSystemPalette() { return studioSystemPalette; },
    get suspendedOrganizationResponse() { return suspendedOrganizationResponse; },
    get switchableOrganizationForBranding() { return switchableOrganizationForBranding; },
    get targetBulk() { return targetBulk; },
    get techPlayModule() { return techPlayModule; },
    get techPlayModulePublic() { return techPlayModulePublic; },
    get tecredes() { return tecredes; },
    get tenantId() { return tenantId; },
    get tenantWhiteLabelPath() { return tenantWhiteLabelPath; },
    get terminalAssignment() { return terminalAssignment; },
    get terminalGroups() { return terminalGroups; },
    get terminalMapForOrganization() { return terminalMapForOrganization; },
    get terminalPreviewFields() { return terminalPreviewFields; },
    get terminalPreviewTimingFields() { return terminalPreviewTimingFields; },
    get attachTerminalFramePreviews() { return attachTerminalFramePreviews; },
    get tintedBrandingImage() { return tintedBrandingImage; },
    get tintedBrandingImageCache() { return tintedBrandingImageCache; },
    get transparentCandidate() { return transparentCandidate; },
    get trialDays() { return trialDays; },
    get updateChildOrganizationStatus() { return updateChildOrganizationStatus; },
    get updateMediaAsset() { return updateMediaAsset; },
    get updateMediaFolder() { return updateMediaFolder; },
    get updateNews() { return updateNews; },
    get updatePlaylistForOrganization() { return updatePlaylistForOrganization; },
    get clearPlaylistContents() { return clearPlaylistContents; },
    get updateTenantWhiteLabel() { return updateTenantWhiteLabel; },
    get validApplicationId() { return validApplicationId; },
    get validExternalUrl() { return validExternalUrl; },
    get validateContentSchedule() { return validateContentSchedule; },
    get verifiedOrganizationBrandingForHostname() { return verifiedOrganizationBrandingForHostname; },
    get verifyOrganizationDomain() { return verifyOrganizationDomain; },
    get weatherFetch() { return weatherFetch; },
    get weatherForecast() { return weatherForecast; },
    get weatherGeocodeLocations() { return weatherGeocodeLocations; },
    get weatherReverseGeocode() { return weatherReverseGeocode; },
    get whiteLabelAssetPath() { return whiteLabelAssetPath; },
    get whiteLabelBuildSnapshot() { return whiteLabelBuildSnapshot; },
    get whiteLabelOrganization() { return whiteLabelOrganization; },
    get withTransaction() { return withTransaction; },
  };
  // Funções por assunto em src/features (antes declaradas aqui dentro).
  const { serializeBuildCreation, publicBuildErrorSummary, whiteLabelBuildSnapshot, buildMatchesProfile, whiteLabelOrganization, ensureWhiteLabelProfile, updateTenantWhiteLabel, restoreTenantWhiteLabel, queueTenantAndroidBuild } = require('./features/aplicativo-android')(routeContext);
  const { playlistTargetZoneId, parseZoneFit, parseZonePositions, saveZoneFit, addSpatialBlock, removeSpatialBlock, frameCurrencyRate, footerLogoAsset, playerFrameFooter } = require('./features/diagramacao-e-rodape')(routeContext);
  const { publicOrganizationDomain, resolveDomainAddresses, checkOrganizationDomainDns, checkOrganizationDomainHttps, verifyOrganizationDomain, organizationDomainForProxy, refreshPlatformManagedOrganizationDomain, platformSubdomainAvailability, getAdminDomainOrganization } = require('./features/dominios')(routeContext);
  const { findPasswordReset, passwordResetBaseOrigin, passwordResetOrigin, passwordResetBrandContext, passwordResetAssetPath, createSelfRegisteredAccount, organizationExists, organizationPathMiddleware, organizationAccountRootId, platformCustomerOrganization, updateChildOrganizationStatus } = require('./features/empresas-e-contas')(routeContext);
  const { sendAccessLink, validExternalUrl, fetchExternalText, loadExternalPreviewImage, validApplicationId, studioPrimaryOrDefault, fontScaleField, targetBulk } = require('./features/geral')(routeContext);
  const { driveFileMediaType, driveFileVersion, driveFilePublic, driveSourcePublic, drivePlaylistModes, loadTecRedesDriveSources, findTecRedesDriveFile, importTecRedesDriveFile, attachTecRedesDriveSourceToPlaylist, reconcileTecRedesDriveSourcePlaylists, proxyTecRedesDriveThumbnail, proxyTecRedesDriveMedia, detachTecRedesDriveSourceFromPlaylist, driveError } = require('./features/google-drive')(routeContext);
  const { resolveLoginSession, studioBrandingRoot, studioBrandingActivePath, studioBrandingUrl, safeStudioColor, defaultStudioSystemPalette, studioSystemPalette, requestedStudioSystemPalette, studioBackgroundConfig, publicLoginTexts, loginTextColumns, saveLoginTexts, publicStudioBranding, adminStudioBranding, organizationBrandingRoot, organizationBrandingActivePath, organizationBrandingUrl, organizationAdminBrandingUrl, brandingSiteTitle, tintedBrandingImage, requestedFaviconSize, organizationBackgroundConfig, publicOrganizationBranding, adminOrganizationBranding, ensureOrganizationBranding, companyDirectoryAvatars, resolveOrganizationBranding, requireOwnOrganizationBranding, organizationBrandingInheritanceInfo, saveOrganizationBrandingInheritance, verifiedOrganizationBrandingForHostname, transparentCandidate, setStudioBrandingVariant, saveStudioLoginBackground, saveStudioLoginBackgroundConfig, setOrganizationBrandingVariant, saveOrganizationLoginBackground, saveOrganizationLoginBackgroundConfig, switchableOrganizationForBranding, composeDerivedIcon, writeDerivedFromLogo, regenerateColorDependentDerived, applyLogoSource, analyzeTenantLogo } = require('./features/marca')(routeContext);
  const { mediaRows, mediaAssetsByIds, mediaFolders, mediaPublic, sendMediaThumbnail, saveMediaUploads, importMediaFromUrl, createMediaFolder, updateMediaFolder, deleteMediaFolder, emptyMediaLibrary, moveMediaAsset, updateMediaAsset, replaceMediaAssetFile, deleteMediaAsset, duplicateMediaAsset, importMediaAssetToOrganization, failMediaUpload, mediaUploadCleanup, whiteLabelAssetRoot, whiteLabelAssetPath, studioBrandingAssetPath, organizationBrandingAssetPath, sendOrganizationBrandingAsset, saveStudioBrandingAsset, saveOrganizationBrandingAsset, saveWhiteLabelAsset } = require('./features/midias')(routeContext);
  const { parseModuleConfig, moduleResourceConfig, moduleResourcePublic, moduleResourceType, moduleResourceRows, moduleRouteOrganizationId, registerTechPlayModuleRoutes, techPlayTikTokXmlEscape } = require('./features/modulos')(routeContext);
  const { newsData, newsEditorData, newsHex, newsXml, newsLines, newsTitleLayout, newsFont, newsFontSize, newsSourceFontSize, newsLogoSize, newsQrSize, newsDecodeXml, newsStripHtml, newsXmlTag, newsXmlAttribute, newsFeedEntries, firstNewsFeedEntry, newsFeedLink, parseNewsFeedEntry, parseNewsFeed, loadExternalSourceContent, downloadNewsImageAsset, downloadNewsImage, createNewsQrCode, newsStoredConfig, normalizeNewsLayout, newsAssetForOrganization, renderNewsImage, ensureNewsRenderedAsset, repairNewsRows, normalizeNewsInput, publicNews, createNews, updateNews } = require('./features/noticias')(routeContext);
  const { playlistViewer, playlistManager, playlistRows, playlistDetail, validateContentSchedule, savePlaylistEntrySchedule, savePlaylistItemSchedule, saveMediaAssetSchedule, listPlayableGroupingResources, playlistGroupingRows, syncPlaylistGroupingInstances, savePlaylistGrouping, duplicatePlaylistGrouping, deletePlaylistGrouping, attachPlaylistGrouping, normalizePlaybackMode, normalizePlaylistDuration, assertPlaylistItems, saveItemSchedule, createPlaylistForOrganization, updatePlaylistForOrganization, clearPlaylistContents, duplicatePlaylistForOrganization, deletePlaylistForOrganization, addMediaAssetToPlaylist, recordPlayback, recordPlaybackBatch, playbackReport, assignTerminalPlaylist } = require('./features/playlists')(routeContext);
  const { weatherJson, weatherLocationFromResult, weatherGeocodeLocations, weatherGeocode, weatherReverseGeocode, weatherForecast, refreshWeatherResource } = require('./features/previsao-do-tempo')(routeContext);
  const { reportBoundary, analyticsForOrganization, advertisingCapacityForOrganization } = require('./features/relatorios')(routeContext);
  const { terminalGroups, saveTerminalGroup, deleteTerminalGroup, terminalAssignment, saveTerminalLocation, renameTerminal, terminalMapForOrganization, endTrialLicenses } = require('./features/telas-e-aparelhos')(routeContext);
  const secret = sessionSecret(options); // falha antes de abrir banco ou criar arquivos
  const databasePath = options.dbPath || process.env.DATABASE_PATH || './data/techplay.db';
  const db = await openDatabase(databasePath);
  await cleanupStaleMediaUploads({ ttlMs: uploadTempTtlMs });
  const passwordResetMailer = options.passwordResetMailer || createPasswordResetMailer(process.env, options.smtpTransport || null);
  const persistSessions = options.persistSessions ?? (process.env.NODE_ENV === 'production' || databasePath !== ':memory:');
  const sessionStorePath = options.sessionStorePath || path.join(path.dirname(path.resolve(databasePath)), 'techplay-sessions.sqlite');
  const sessionStore = persistSessions ? new SQLiteStore({
    dir: path.dirname(sessionStorePath),
    db: path.basename(sessionStorePath),
    table: 'sessions',
    createDirIfNotExists: true
  }) : null;
  if (options.seed) await seedDatabase(db);
  const tecredes = createTecRedesClient({
    baseUrl: options.tecredesBaseUrl,
    driveOwner: options.tecredesDriveOwner,
    fetchImpl: options.tecredesFetch
  });
  // URLs cadastradas por usuarios (RSS e imagens) nunca podem alcancar a rede interna.
  const externalFetch = options.externalFetch || createSafeFetch();
  let rssActive = 0;
  const rssQueue = [];
  async function withRssConcurrency(work) {
    if (rssActive >= rssConcurrency) await new Promise((resolve) => rssQueue.push(resolve));
    rssActive++;
    try { return await work(); } finally { rssActive--; rssQueue.shift()?.(); }
  }
  async function organizationStorageQuota(orgId) {
    const row = await get(db, 'SELECT quota_bytes FROM organization_storage_quotas WHERE organization_id=?', [orgId]);
    return Number(row?.quota_bytes || storageQuotaBytes);
  }
  async function setOrganizationStorageQuota(orgId, quotaBytes) {
    await run(db, `INSERT INTO organization_storage_quotas(organization_id,quota_bytes,updated_at) VALUES(?,?,?)
      ON CONFLICT(organization_id) DO UPDATE SET quota_bytes=excluded.quota_bytes,updated_at=excluded.updated_at`, [orgId, quotaBytes, nowIso()]);
    return organizationStorageQuota(orgId);
  }
  const weatherFetch = options.weatherFetch || globalThis.fetch;
  const currencyFetch = options.currencyFetch || globalThis.fetch;
  const currencyRateCache = new Map();
  const radioDirectoryCache = new Map();
  const resolveCname = options.cnameResolver || ((hostname) => dns.resolveCname(hostname));
  const resolveIpv4 = options.ipv4Resolver || ((hostname) => dns.resolve4(hostname));
  const resolveIpv6 = options.ipv6Resolver || ((hostname) => dns.resolve6(hostname));
  const domainHttpsFetch = options.domainHttpsFetch || createSafeFetch({ maxBytes: 64 * 1024, maxRedirects: 0 });

  const deviceAuth = createDeviceAuth(db, { mode: options.deviceAuth || process.env.TECPLAY_DEVICE_AUTH });

  const app = express();
  const opsController = require('./shared/ops-maintenance').createOpsController({
    db, dbPath: options.dbPath || process.env.TECHPLAY_DB_PATH || path.join(__dirname, '..', 'data', 'techplay.sqlite'), backupDir: options.backupDir,
    artifactsRoot: path.join(__dirname, '..', 'artifacts', 'android'),
    requireRole, connectionWindowMs: CONNECTION_WINDOW_MS
  });
  app.use(opsController.middleware);
  app.locals.db = db;
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'"
    });
    if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=15552000');
    next();
  });
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
  // Clients send uncompressed bodies. Reject compressed input before body-parser decodes it
  // (GHSA-27r3-jxmh-p828), including the larger authenticated MCP parser.
  app.use(['/api/studio/branding/login-texts', '/api/admin/studio-branding/login-texts'], express.json({ limit: '1500kb', inflate: false }));
  // Authenticate before accepting larger MCP media payloads.
  app.post('/api/mcp', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }),
    async (req, res, next) => {
      const match = /^Bearer (tp_mcp_[A-Za-z0-9_-]{43})$/.exec(req.get('authorization') || '');
      const token = match && await get(db, `SELECT a.id FROM remote_agent_tokens a
        LEFT JOIN organizations o ON o.id=a.organization_id
        LEFT JOIN users u ON u.id=a.created_by
        WHERE a.token_hash=? AND a.revoked_at IS NULL AND a.expires_at>?
          AND ((a.organization_id IS NOT NULL AND o.status='ACTIVE') OR (a.organization_id IS NULL AND u.status='ACTIVE' AND u.deleted_at IS NULL))`,
      [crypto.createHash('sha256').update(match[1]).digest('hex'), nowIso()]);
      if (!token) return res.status(401).json({ success: false, code: 'AGENT_AUTH_REQUIRED' });
      next();
    }, express.json({ limit: '9mb', inflate: false }));
  app.use('/api/player/capture', express.raw({ type: 'image/jpeg', limit: '1mb', inflate: false }));
  app.use('/api/player/live-frame', express.raw({ type: 'image/jpeg', limit: '1mb', inflate: false }));
  app.use(express.json({ limit: '100kb', inflate: false }));
  app.use(session({
    secret,
    ...(sessionStore ? { store: sessionStore } : {}),
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
  }));
  app.use(bindTabSession);
  app.use(validateSession);
  app.use('/api', async (req, res, next) => {
    if (req.path === '/auth/login' || req.path === '/auth/logout') return next();
    if (!req.session.user?.id) return next();
    const current = await get(db, 'SELECT role,status,deleted_at FROM users WHERE id=?', [req.session.user.id]);
    if (!current || current.deleted_at || current.status !== 'ACTIVE' || (current.role !== req.session.user.role && current.role !== 'SUPER_ADMIN')) {
      req.session.user = null;
      return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
    }
    if (req.session.user.role !== 'SUPER_ADMIN' && req.session.user.organizationId) {
      const membership = await get(db, `WITH RECURSIVE ancestors(id,parent_organization_id) AS (
        SELECT id,parent_organization_id FROM organizations WHERE id=?
        UNION ALL SELECT o.id,o.parent_organization_id FROM organizations o JOIN ancestors a ON o.id=a.parent_organization_id
      ) SELECT 1 FROM memberships m JOIN ancestors a ON a.id=m.organization_id
        WHERE m.user_id=? AND (m.organization_id=? OR m.role='ADMIN') LIMIT 1`,
      [req.session.user.organizationId,req.session.user.id,req.session.user.organizationId]);
      if (!membership) {
        req.session.user = null;
        return fail(res, 401, 'AUTH_REQUIRED', 'Faça login para continuar.');
      }
    }
    if (req.session.user.role !== 'SUPER_ADMIN' && req.path !== '/auth/logout' &&
        await isSuspendedOrganizationAccess(db, req.session.user.organizationId, req.session.user.customerId)) {
      req.session.user = null;
      return suspendedOrganizationResponse(res);
    }
    next();
  });
  // Anunciantes e credenciados (perfis externos) usam só as rotas comerciais, de BI, audiência e relatórios.
  // A área interna /api/studio/* (frota, licenças, aparelhos, relatórios da empresa toda) é vetada para eles.
  app.use('/api/studio', (req, res, next) => (req.session?.user?.commercialProfile
    ? fail(res, 403, 'EXTERNAL_PROFILE_FORBIDDEN', 'Este perfil não tem acesso à área interna da empresa.')
    : next()));
  // CSRF: alem do SameSite=Lax, escrita com sessao so e aceita da propria origem.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !origin || !req.session.user ||
        (req.method === 'POST' && req.path === '/api/auth/company-handoff/consume')) return next();
    let originHost = null;
    try { originHost = new URL(origin).host; } catch (_) { /* "null" e valores invalidos sao recusados */ }
    return originHost === req.get('host') ? next() : fail(res, 403, 'CROSS_ORIGIN_FORBIDDEN', 'Origem da requisição não permitida.');
  });
  app.use('/api/auth/change-password', rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/login', rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/register', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/request', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/complete', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/validate', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/password-reset/branding', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth/set-password', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));
  const accessLinks = createAccessLinks(db);
  // Codigos de ativacao tem 6 digitos: limita tentativas erradas por usuario.
  const activationLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    skipSuccessfulRequests: true, keyGenerator: (req) => String(req.session.user.id),
    handler: (req, res) => fail(res, 429, 'ACTIVATION_RATE_LIMITED', 'Muitas tentativas de ativação. Aguarde alguns minutos e tente novamente.')
  });
  let publicIndexHtml = null;
  let publicAssetVersions = null;
  function versionPublicAssets(html) {
    if (!publicAssetVersions || process.env.NODE_ENV !== 'production') {
      const js = appBundle().etag.replace(/[^a-f0-9]/g, '');
      const css = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(PUBLIC_DIR, 'styles.css'))).digest('hex');
      publicAssetVersions = { js, css };
    }
    return html
      .replace(/(\/app\.js\?v=)[^"']+/g, (_, prefix) => prefix + publicAssetVersions.js)
      .replace(/(\/styles\.css\?v=)[^"']+/g, (_, prefix) => prefix + publicAssetVersions.css);
  }
  app.get(['/', '/index.html'], async (req, res, next) => {
    try {
      if (publicIndexHtml === null) publicIndexHtml = await fs.promises.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      const host = req.get('x-techplay-host') || req.hostname;
      const tenantBranding = await verifiedOrganizationBrandingForHostname(host);
      const branding = tenantBranding
        ? { ...publicOrganizationBranding(tenantBranding.branding, tenantBranding.brandingOrganization.id),
            site_title: brandingSiteTitle(tenantBranding.hostname, tenantBranding.organization.name, tenantBranding.branding.site_title),
            organization_name: tenantBranding.organization.name }
        : publicStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1'));
      const { hostBrandedHtml } = require('./shared/host-branding-html');
      let html = hostBrandedHtml(versionPublicAssets(publicIndexHtml), branding, Boolean(tenantBranding));
      if (await googleLogin.isAvailable(req)) {
        html = html.replace(' disabled title="Acesso com Google ainda não conectado"', ' data-google-available="true"');
      }
      return res.set('Cache-Control', 'no-store').type('html').send(html);
    } catch (error) { return next(error); }
  });
  app.get('/app.js', serveAppBundle);
  let productionStyles = null;
  app.get('/styles.css', async (req, res, next) => {
    try {
      if (!productionStyles || process.env.NODE_ENV !== 'production') {
        const body = await fs.promises.readFile(path.join(PUBLIC_DIR, 'styles.css'));
        const etag = '"' + require('node:crypto').createHash('sha1').update(body).digest('hex') + '"';
        productionStyles = { body, etag };
      }
      return await sendStyles(req, res, productionStyles.body, 'text/css', productionStyles.etag);
    } catch (error) { return next(error); }
  });
  app.use(express.static(PUBLIC_DIR, {
    extensions: ['html'],
    setHeaders(res, file) {
      const relative = path.relative(PUBLIC_DIR, file).replace(/\\/g, '/');
      if (/^vendor\/maplibre-4\.7\.1\/maplibre-gl\.(js|css)$/.test(relative)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (relative === 'brazil-map.svg') {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      }
    }
  }));
  app.locals.db = db;
  let buildCreationLock = Promise.resolve();

  require('./routes/01-publico')(routeContext);

  const googleLogin = registerGoogleLogin(app, { db, resolveLoginSession, createSelfRegisteredAccount, requestTabId, config: options.googleOAuth, fetchImpl: options.googleOAuthFetch });
  app.post('/api/auth/login', async (req, res) => {
    try {
      const identifier = email(req.body.email);
      let user = await get(db, 'SELECT * FROM users WHERE email = ?', [identifier]);
      // The login field also accepts a display name when it identifies one account.
      if (!user && identifier && !identifier.includes('@')) {
        const matches = await all(db, 'SELECT * FROM users WHERE lower(trim(name)) = ? LIMIT 2', [identifier]);
        if (matches.length === 1) user = matches[0];
      }
      if (!user || user.status !== 'ACTIVE' || !(await bcrypt.compare(String(req.body.password || ''), user.password_hash))) {
        return fail(res, 401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');
      }
      const loginSession = await resolveLoginSession(user);
      if (!loginSession) return suspendedOrganizationResponse(res);
      req.session.user = { ...loginSession, sessionVersion: Number(user.session_version || 0) };
      return ok(res, { user: req.session.user });
    } catch (error) { return fail(res, 500, 'LOGIN_FAILED', 'Não foi possível concluir o login.', { detail: error.message }); }
  });
  const PASSWORD_RESET_TTL_MS = 45 * 60 * 1000;
  const passwordResetTokenHash = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');
  require('./routes/02-senha')(routeContext);
  const trialDays = Math.max(0, Number(options.trialDays ?? process.env.TECPLAY_TRIAL_DAYS ?? 0) || 0);
  let registrationLock = Promise.resolve();
  app.post('/api/auth/register', async (req, res) => {
    const name = clean(req.body?.name, 120);
    const companyName = clean(req.body?.companyName, 120);
    const userEmail = email(req.body?.email);
    const password = String(req.body?.password || '');
    const passwordConfirm = String(req.body?.passwordConfirm || '');
    const passwordLength = Array.from(password).length;

    if (!name || !companyName) return fail(res, 400, 'REGISTRATION_FIELDS_REQUIRED', 'Informe seu nome e o nome da empresa.');
    if (userEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(userEmail)) return fail(res, 400, 'INVALID_EMAIL', 'Informe um e-mail válido.');
    if (passwordLength < 8 || Buffer.byteLength(password, 'utf8') > 72) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter de 8 a 72 caracteres.');
    if (password !== passwordConfirm) return fail(res, 400, 'PASSWORD_MISMATCH', 'As senhas não coincidem.');

    try {
      req.session.user = await createSelfRegisteredAccount({name,companyName,userEmail,password});
      return res.status(201).json({ success: true, user: req.session.user });
    } catch (error) {
      if (error.statusCode) return fail(res, error.statusCode, error.code, error.message);
      if (error.code === 'SQLITE_CONSTRAINT' && /users\.email/i.test(error.message || '')) return fail(res, 409, 'EMAIL_IN_USE', 'Este e-mail já está cadastrado.');
      return fail(res, 500, 'REGISTRATION_FAILED', 'Não foi possível concluir o cadastro. Tente novamente.');
    }
  });
  app.post('/api/auth/set-password', async (req, res) => {
    const password = String(req.body?.password || '');
    if (Array.from(password).length < 8 || Buffer.byteLength(password, 'utf8') > 72) return fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter de 8 a 72 caracteres.');
    const userId = await accessLinks.consume(String(req.body?.token || ''));
    if (!userId) return fail(res, 400, 'ACCESS_LINK_INVALID', 'Este link não é mais válido. Peça um novo ao administrador.');
    await run(db, 'UPDATE users SET password_hash=?, session_version=session_version+1, updated_at=? WHERE id=?', [await bcrypt.hash(password, 10), nowIso(), userId]);
    return ok(res);
  });
  require('./routes/03-contas')(routeContext);

  const driveThumbnailCache = new Map();
  const driveThumbnailPending = new Map();
  const externalContentCache = new Map();
  const externalContentPending = new Map();
  const externalPreviewImageCache = new Map();
  const externalPreviewImagePending = new Map();
  const mediaThumbnailCache = new Map();
  const mediaThumbnailPending = new Map();
  const newsRenderRepairLocks = new Map();
  // Como cada área da tela dividida exibe o conteúdo: preencher (corta), inteiro (sobra faixa) ou esticar.
  const ZONE_FITS = new Set(['fill', 'contain', 'stretch']);

  const maxUploadBytes = Math.max(10 * 1024 * 1024, Number(process.env.TECPLAY_MAX_UPLOAD_BYTES || 250 * 1024 * 1024));
  const mediaUpload = multer({ defParamCharset: 'utf8',  storage: multer.diskStorage({ destination: (req, file, callback) => { const incoming = path.join(MEDIA_ROOT, '.incoming'); fs.promises.mkdir(incoming, { recursive: true }).then(() => callback(null, incoming), callback); }, filename: (req, file, callback) => callback(null, crypto.randomUUID()) }), limits: { files: 30, fileSize: maxUploadBytes }, fileFilter: (req, file, callback) => callback(null, true) });
  const newsLogoUpload = multer({ defParamCharset: 'utf8',  storage: multer.memoryStorage(), limits: { files: 1, fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, callback) => callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) });
  require('./routes/04-noticias')(routeContext);
  require('./routes/04-noticias')(routeContext, true);

  const moduleViewer = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('content.view')];
  const moduleManager = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('content.create')];
  const modulePathViewer = [requireRole('SUPER_ADMIN')];
  const modulePathManager = [requireRole('SUPER_ADMIN')];
  registerTechPlayModuleRoutes('/api/org', moduleViewer, moduleManager, [playlistManager]);
  registerTechPlayModuleRoutes('/api/organizations/:orgId', modulePathViewer, modulePathManager);
  app.get('/api/techplay/public/tiktok/resources/:resourceId/rss.xml', async (req, res) => {
    const resourceId = clean(req.params.resourceId, 100);
    const resource = await get(db, 'SELECT * FROM techplay_module_resources WHERE id=? AND module_key=? AND resource_type IN (?,?) AND status=?', [resourceId, 'tiktok', 'playlist', 'collection', 'ACTIVE']);
    if (!resource) return res.status(404).type('text/plain').send('TikTok playlist not found');
    let config = {};
    try { config = JSON.parse(resource.config_json || '{}'); } catch (_) { config = {}; }
    const videos = Array.isArray(config.videoLinks) ? config.videoLinks.filter((video) => video && video.url && video.active !== false) : [];
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const playlistUrl = `${baseUrl}/api/techplay/public/tiktok/resources/${encodeURIComponent(resource.id)}/rss.xml`;
    const items = videos.map((video, index) => {
      const title = video.caption || video.title || `Vídeo TikTok ${index + 1}`;
      const author = video.authorName || video.authorUsername || '';
      const description = [title, author ? `Autor: ${author}` : '', video.normalizedUrl || video.url].filter(Boolean).join(' · ');
      const videoId = video.videoId || video.video_id || video.id || video.url;
      const thumbnail = validExternalUrl(video.thumbnailUrl || video.thumbnail_url || '') || '';
      const published = video.createdAt || video.created_at || resource.updated_at || resource.created_at;
      return `<item><title>${techPlayTikTokXmlEscape(title)}</title><link>${techPlayTikTokXmlEscape(video.url)}</link><guid isPermaLink="false">${techPlayTikTokXmlEscape(videoId)}</guid><description>${techPlayTikTokXmlEscape(description)}</description>${published ? `<pubDate>${techPlayTikTokXmlEscape(new Date(published).toUTCString())}</pubDate>` : ''}${thumbnail ? `<media:thumbnail url="${techPlayTikTokXmlEscape(thumbnail)}"/>` : ''}<media:content url="${techPlayTikTokXmlEscape(video.url)}" medium="video" type="text/html"/></item>`;
    }).join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${techPlayTikTokXmlEscape(resource.name)}</title><link>${techPlayTikTokXmlEscape(playlistUrl)}</link><description>${techPlayTikTokXmlEscape(`Playlist pública do TikTok ${resource.name}`)}</description><generator>Sistema</generator><lastBuildDate>${techPlayTikTokXmlEscape(new Date().toUTCString())}</lastBuildDate>${items}</channel></rss>`;
    return res.type('application/rss+xml').set('Cache-Control', 'no-store, max-age=0').send(xml);
  });
  const driveViewer = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('drive.view')];
  const driveManager = [requireOrganizationRole('ADMIN', 'EDITOR'), requirePermission('drive.create')];
  require('./routes/05-google-drive')(routeContext);
  const currentPlaylistPrefix = '/api/org';
  require('./routes/06-playlists-e-midias')(routeContext);
  require('./routes/21-compartilhados')(routeContext);

  require('./routes/07-painel-e-relatorios')(routeContext);

  const buildSnapshotKeys = [
    'organization_id', 'white_label_profile_id', 'display_name', 'slug', 'application_id',
    'version_name', 'version_code', 'primary_color', 'background_color',
    'logo_path', 'logo_source', 'icon_path', 'icon_source',
    'tv_banner_path', 'tv_banner_source', 'splash_path', 'splash_source', 'core_version'
  ];
  // #2BD576 era o verde padrão antigo; quem nunca escolheu cor passa a ver o azul padrão.
  const DEFAULT_STUDIO_PRIMARY = '#2B6FD6';
  const LOGIN_LAYOUTS = ['CARD', 'SPLIT', 'SPLIT_RIGHT'], CARD_CORNERS = ['square', 'soft', 'round'], LOGO_SIZES = ['small', 'medium', 'large'];
  const tintedBrandingImageCache = new Map();
  app.get('/api/internal/domain/route', async (req, res) => {
    const hostname = normalizeDomainHostname(req.query.hostname);
    const forwardedHost = normalizeDomainHostname(req.get('x-forwarded-host'));
    const remote = req.socket.remoteAddress?.replace(/^::ffff:/, '');
    if ((remote !== '127.0.0.1' && remote !== '::1' && remote !== '172.22.0.1') || !hostname || forwardedHost !== hostname) return res.sendStatus(404);
    try {
      const domain = await organizationDomainForProxy(hostname);
      res.set('X-TechPlay-Domain', domain ? 'true' : 'false').sendStatus(200);
    } catch (_) {
      res.set('X-TechPlay-Domain', 'false').sendStatus(200);
    }
  });
  app.get('/api/internal/domain/tls-authorize', async (req, res) => {
    const hostname = normalizeDomainHostname(req.query.hostname);
    const remote = req.socket.remoteAddress?.replace(/^::ffff:/, '');
    if (remote !== '172.29.0.3' || !hostname || req.get('x-forwarded-for')) return res.sendStatus(404);
    try {
      const domain = await organizationDomainForProxy(hostname);
      return res.sendStatus(domain ? 200 : 404);
    } catch (_) {
      return res.sendStatus(404);
    }
  });
  const studioBrandingUpload = multer({ defParamCharset: 'utf8',
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype))
  });
  const studioBrandingBackgroundUpload = multer({ defParamCharset: 'utf8',
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype))
  });
  require('./routes/08-marca')(routeContext);
  for (const kind of ['login', 'studio']) {
    app.post(`/api/admin/studio-branding/${kind}`, requireRole('SUPER_ADMIN'), (req, res, next) => studioBrandingUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveStudioBrandingAsset(req, res, kind));
    app.post(`/api/admin/studio-branding/${kind}/save`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, req.body?.variant === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL'));
    app.post(`/api/admin/studio-branding/${kind}/use-original`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, 'ORIGINAL'));
    app.post(`/api/admin/studio-branding/${kind}/remove-background`, requireRole('SUPER_ADMIN'), async (req, res) => setStudioBrandingVariant(req, res, kind, 'TRANSPARENT'));
    app.post(`/api/admin/studio-branding/${kind}/restore-default`, requireRole('SUPER_ADMIN'), async (req, res) => {
      const prefix = kind === 'login' ? 'login' : 'studio';
      await run(db, `UPDATE studio_branding_settings SET ${prefix}_logo_original_path=NULL,${prefix}_logo_processed_path=NULL,${prefix}_logo_active_variant='DEFAULT',${prefix}_logo_transparency_status='UNKNOWN',${prefix}_logo_transparency_confidence=NULL,updated_at=?,updated_by_user_id=? WHERE id=1`, [nowIso(), req.session.user.id]);
      return ok(res, { branding: adminStudioBranding(await get(db, 'SELECT * FROM studio_branding_settings WHERE id=1')) });
    });
  }
  require('./routes/09-marca')(routeContext);
  require('./routes/10-dominios')(routeContext);
  require('./routes/11-dominios')(routeContext);
  async function requireCompanyBrandingAdmin(req, res, next) {
    const selected = req.get('X-TecPlay-Branding-Organization');
    if (!selected || req.session.user?.role !== 'SUPER_ADMIN') return requireTenantOrganizationAdmin(req, res, next);
    const org = await get(db, "SELECT * FROM organizations WHERE id=? AND status='ACTIVE' AND type IN ('CUSTOMER','LINKED')", [clean(selected, 100)]);
    if (!org) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa não encontrada.');
    let root = org;
    const visited = new Set();
    while (root.parent_organization_id && !visited.has(root.id)) {
      visited.add(root.id);
      root = await get(db, 'SELECT * FROM organizations WHERE id=?', [root.parent_organization_id]);
      if (!root) return fail(res, 404, 'ORGANIZATION_NOT_FOUND', 'Empresa principal não encontrada.');
    }
    req.whiteLabelOrganization = org;
    req.organizationOwnerRootId = root.id;
    return next();
  }
  app.get('/api/studio/branding', requireCompanyBrandingAdmin, async (req, res) => {
    const resolved = await resolveOrganizationBranding(req.whiteLabelOrganization.id);
    const domain = await get(db, 'SELECT hostname,status FROM organization_domains WHERE organization_id=?', [req.whiteLabelOrganization.id]);
    const branding = adminOrganizationBranding(resolved.branding, resolved.organization.id);
    if (req.session.user.role === 'SUPER_ADMIN') {
      const asset = kind => organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id)
        ? `/api/admin/organizations/${encodeURIComponent(resolved.organization.id)}/studio-branding/assets/${kind}?v=${encodeURIComponent(resolved.branding.updated_at || '1')}` : null;
      branding.studio_logo_url = asset('studio');
      branding.login_logo_url = asset('login');
      branding.favicon_url = asset('favicon');
      branding.login_background = { ...branding.login_background, image_url: asset('login-background') };
    }
    for (const [field, kind] of [['studio_logo_file_info', 'studio'], ['favicon_file_info', 'favicon']]) {
      if (branding[field]) continue;
      const file = organizationBrandingActivePath(resolved.branding, kind, resolved.organization.id);
      if (!file) continue;
      try {
        const meta = await sharp(file).metadata();
        branding[field] = { name: 'Imagem salva', format: meta.format.toUpperCase(), width: meta.width, height: meta.height };
      } catch (_) {}
    }
    return ok(res, { branding: { ...branding, site_title: brandingSiteTitle(domain?.hostname, req.whiteLabelOrganization.name, resolved.branding.site_title), domain_hostname: domain?.hostname || null, domain_status: domain?.status || null }, inheritance: await organizationBrandingInheritanceInfo(req) });
  });
  require('./routes/12-marca')(routeContext);
  for (const kind of ['login', 'studio']) {
    app.post(`/api/studio/branding/${kind}`, requireCompanyBrandingAdmin, (req, res, next) => studioBrandingUpload.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveOrganizationBrandingAsset(req, res, kind, req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/save`, requireCompanyBrandingAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, req.body?.variant === 'TRANSPARENT' ? 'TRANSPARENT' : 'ORIGINAL', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/use-original`, requireCompanyBrandingAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, 'ORIGINAL', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/remove-background`, requireCompanyBrandingAdmin, async (req, res) => setOrganizationBrandingVariant(req, res, kind, 'TRANSPARENT', req.whiteLabelOrganization));
    app.post(`/api/studio/branding/${kind}/restore-default`, requireCompanyBrandingAdmin, async (req, res) => {
      if (!await requireOwnOrganizationBranding(req, res, req.whiteLabelOrganization)) return;
      const prefix = kind === 'login' ? 'login' : 'studio';
      await ensureOrganizationBranding(req.whiteLabelOrganization);
      await run(db, `UPDATE organization_branding_settings SET ${prefix}_logo_original_path=NULL,${prefix}_logo_processed_path=NULL,${prefix}_logo_active_variant='DEFAULT',${prefix}_logo_transparency_status='UNKNOWN',${prefix}_logo_transparency_confidence=NULL,updated_at=?,updated_by_user_id=? WHERE organization_id=?`, [nowIso(), req.session.user.id, req.whiteLabelOrganization.id]);
      return ok(res, { branding: adminOrganizationBranding(await get(db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [req.whiteLabelOrganization.id]), req.whiteLabelOrganization.id) });
    });
  }
  require('./routes/13-marca')(routeContext);
  const platformCompanyAccessCatalog = {
    entitlements: new Set(['image','video','instagram','youtube','google_drive','tiktok','rss','reports']),
    permissions: new Set(['content.view','content.create','content.edit','content.delete','youtube.view','youtube.create','youtube.edit','youtube.delete','instagram.view','instagram.create','instagram.edit','instagram.delete','drive.view','drive.create','drive.edit','drive.delete','reports.view','reports.export','users.view','users.create','users.edit','users.delete','licenses.view','players.view','terminals.view','playlists.view','playlists.manage'])
  };
  require('./routes/14-organizacoes')(routeContext);
  const uploadAsset = multer({ defParamCharset: 'utf8',  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req,file,cb) => cb(null, ['image/png','image/jpeg','image/webp'].includes(file.mimetype)) });
  app.get('/api/admin/organizations/:orgId/white-label/assets/:kind', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const column={logo:'logo_path',icon:'icon_path',banner:'tv_banner_path',splash:'splash_path','logo-transparent':'logo_transparent_path'}[req.params.kind]; if(!column)return fail(res,400,'INVALID_ASSET','Asset inválido.'); const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const resolved=whiteLabelAssetPath(profile?.[column],org.id); if(!resolved)return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.'); try{const stat=await fs.promises.stat(resolved); if(!stat.isFile())return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.'); res.set('Cache-Control','private, no-cache, no-store, must-revalidate'); res.type('png'); return res.send(await fs.promises.readFile(resolved));}catch(e){return fail(res,404,'ASSET_NOT_FOUND','Prévia não encontrada.');} });
  app.post('/api/admin/organizations/:orgId/white-label/logo/analyze-background', requireRole('SUPER_ADMIN'), async (req,res)=>{ const org=await whiteLabelOrganization(req,res); if(!org||res.headersSent)return; const profile=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]); const currentLogo=whiteLabelAssetPath(profile?.logo_path,org.id); const previousTransparent=profile?.logo_source==='TRANSPARENT'&&profile.logo_path===profile.logo_transparent_path; const original=whiteLabelAssetPath(previousTransparent?profile.logo_original_path:profile?.logo_path,org.id); if(!original||!currentLogo)return fail(res,404,'LOGO_NOT_FOUND','Logo não encontrada.'); const result=await transparentCandidate(await fs.promises.readFile(original), { preserveDarkForeground: true }); const dir=path.dirname(original); if(result.status==='REMOVABLE'&&result.buffer){const candidate=path.join(dir,`${Date.now()}-${crypto.randomUUID()}-logo-transparent.png`);await fs.promises.writeFile(candidate,result.buffer);await run(db,'UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=?,logo_source=\'ORIGINAL\',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?',[original,candidate,result.status,result.confidence,nowIso(),org.id]);}else await run(db,'UPDATE white_label_profiles SET logo_original_path=?,logo_transparent_path=NULL,logo_source=\'ORIGINAL\',logo_transparency_status=?,logo_transparency_confidence=?,updated_at=? WHERE organization_id=?',[original,result.status,result.confidence,nowIso(),org.id]); return ok(res,{available:result.status==='REMOVABLE',nativeAlpha:result.status==='NATIVE',status:result.status,confidence:result.confidence,profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])}); });
  app.post('/api/admin/organizations/:orgId/white-label/logo/apply-transparent', requireRole('SUPER_ADMIN'), async (req,res)=>applyLogoSource(req,res,'TRANSPARENT'));
  app.post('/api/admin/organizations/:orgId/white-label/logo/use-original', requireRole('SUPER_ADMIN'), async (req,res)=>applyLogoSource(req,res,'ORIGINAL'));
  for (const kind of ['logo','icon','banner','splash']) app.post(`/api/admin/organizations/:orgId/white-label/assets/${kind}`, requireRole('SUPER_ADMIN'), (req,res,next)=>uploadAsset.single('file')(req,res,(err)=>err?fail(res,400,'INVALID_UPLOAD','Upload inválido ou acima do limite.'):next()), async(req,res)=>saveWhiteLabelAsset(req,res,kind));
  for (const kind of ['icon','banner','splash']) app.post(`/api/admin/organizations/:orgId/white-label/assets/${kind}/derived`, requireRole('SUPER_ADMIN'), async(req,res)=>{const org=await whiteLabelOrganization(req,res);if(!org||res.headersSent)return;const p=await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id]);if(!p?.logo_path||!fs.existsSync(p.logo_path))return fail(res,409,'LOGO_REQUIRED','Faça upload da logo primeiro.');const dir=path.dirname(p.logo_path),out=path.join(dir,`${Date.now()}-${kind}-derived.png`);try{if(kind==='icon')await fs.promises.writeFile(out,await composeDerivedIcon(p.logo_path,p.background_color));else{let image=sharp(p.logo_path);if(kind==='banner')image=image.resize(1280,720,{fit:'contain',background:p.background_color||'#101114'});else image=image.resize(1080,1920,{fit:'contain',background:p.background_color||'#101114'});await image.png().toFile(out);}const col=kind==='icon'?'icon':kind==='banner'?'tv_banner':'splash';const kindCol=kind==='icon'?'icon_kind':kind==='banner'?'tv_banner_kind':'splash_kind';await run(db,`UPDATE white_label_profiles SET ${col}_path=?,${kindCol}='DERIVED',updated_at=? WHERE organization_id=?`,[out,nowIso(),org.id]);await audit(db,req.session.user.id,req.session.user.customerId,'WHITE_LABEL',org.id,'WHITE_LABEL_ASSET_DERIVED',null,{organizationId:org.id,asset:kind});return ok(res,{profile:await get(db,'SELECT * FROM white_label_profiles WHERE organization_id=?',[org.id])});}catch(e){return fail(res,400,'DERIVATION_FAILED','Não foi possível gerar o asset.');}});
   const tenantWhiteLabelPath = '/api/studio/white-label';
   require('./routes/15-outros')(routeContext);
   for (const kind of ['logo', 'icon', 'banner', 'splash']) app.post(`${tenantWhiteLabelPath}/assets/${kind}`, requireTenantOrganizationAdmin, (req, res, next) => uploadAsset.single('file')(req, res, error => error ? fail(res, 400, 'INVALID_UPLOAD', 'Upload inválido ou acima do limite.') : next()), async (req, res) => saveWhiteLabelAsset(req, res, kind));
   for (const kind of ['icon', 'banner', 'splash']) app.post(`${tenantWhiteLabelPath}/assets/${kind}/derived`, requireTenantOrganizationAdmin, async (req, res) => {
     const org = req.whiteLabelOrganization;
     const profile = await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]);
     if (!profile?.logo_path || !fs.existsSync(profile.logo_path)) return fail(res, 409, 'LOGO_REQUIRED', 'Faça upload da logo primeiro.');
     const dir = path.dirname(profile.logo_path), output = path.join(dir, `${Date.now()}-${kind}-derived.png`);
     try {
       if (kind === 'icon') await fs.promises.writeFile(output, await composeDerivedIcon(profile.logo_path, profile.background_color));
       else { let image = sharp(profile.logo_path); image = kind === 'banner' ? image.resize(320, 180, { fit: 'contain', background: profile.background_color || '#101114' }) : image.resize(1080, 1920, { fit: 'contain', background: profile.background_color || '#101114' }); await image.png().toFile(output); }
       const column = kind === 'icon' ? 'icon_path' : kind === 'banner' ? 'tv_banner_path' : 'splash_path';
       const kindColumn = kind === 'icon' ? 'icon_kind' : kind === 'banner' ? 'tv_banner_kind' : 'splash_kind';
       await run(db, `UPDATE white_label_profiles SET ${column}=?,${kindColumn}='DERIVED',updated_at=? WHERE organization_id=?`, [output, nowIso(), org.id]);
       await audit(db, req.session.user.id, req.session.user.customerId, 'WHITE_LABEL', org.id, 'WHITE_LABEL_ASSET_DERIVED', null, { organizationId: org.id, asset: kind });
       return ok(res, { profile: await get(db, 'SELECT * FROM white_label_profiles WHERE organization_id=?', [org.id]) });
     } catch (_) { return fail(res, 400, 'DERIVATION_FAILED', 'Não foi possível gerar o asset.'); }
   });

   require('./routes/16-empresas')(routeContext);
  require('./routes/17-telas-e-aparelhos')(routeContext);
  require('./routes/18-organizacoes')(routeContext);
  require('./routes/19-organizacoes')(routeContext);
  // APK genérico: baixa sem login para o endereço ser digitado direto na TV.
  const defaultApkPath = path.resolve(options.defaultApkPath || process.env.TECPLAY_DEFAULT_APK || path.join(__dirname, '..', 'artifacts', 'android', 'default', 'TecPlay.apk'));
  const defaultApkAvailable = () => { try { return fs.statSync(defaultApkPath).isFile(); } catch { return false; } };
  require('./routes/20-telas-e-aparelhos')(routeContext);
  const replaceDeviceHandler = async (req, res) => {
    const activationCode = clean(req.body.activationCode, 6);
    if (!/^\d{6}$/.test(activationCode)) return fail(res, 400, 'INVALID_ACTIVATION', 'Informe um código de ativação válido.');
    try {
      const customerId = req.session.user.role === 'SUPER_ADMIN'
        ? (await get(db, 'SELECT customer_id FROM terminals WHERE id = ?', [req.params.id]))?.customer_id
        : tenantId(req);
      if (!customerId) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      if (req.session.user.role !== 'SUPER_ADMIN' && !(await get(db, 'SELECT id FROM terminals WHERE id=? AND organization_id=?', [req.params.id, organizationId(req)]))) return fail(res, 404, 'TERMINAL_NOT_FOUND', 'Tela não encontrada.');
      const activation = await replaceTerminalDevice(db, req.params.id, customerId, req.session.user.id, activationCode);
      return ok(res, { activation, terminal: await getTerminalDetail(db, req.params.id) });
    } catch (error) { return fail(res, error.statusCode || 500, error.code || 'DEVICE_REPLACEMENT_FAILED', error.statusCode ? error.message : 'Não foi possível substituir o aparelho.', { detail: error.statusCode ? undefined : error.message }); }
  };
  require('./routes/21-telas-e-aparelhos')(routeContext);
  require('./routes/22-aplicativo-android')(routeContext);
  require('./routes/23-comercial-ads-bi')(routeContext);
  require('./routes/24-tecplay-filas')(routeContext);
  require('./remote-tools').registerRemoteTools(routeContext);

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'encoding.unsupported') {
      return res.status(415).json({ success: false, code: 'UNSUPPORTED_CONTENT_ENCODING' });
    }
    console.error('[TechPlay][HTTP]', error);
    return fail(res, 500, 'INTERNAL_ERROR', 'Erro interno local.');
  });
  if (process.env.ANDROID_BUILD_WORKER_MODE !== 'external') {
    const buildWorker = createBuildWorker(db); app.locals.buildWorker = buildWorker; await buildWorker.start();
  }
  let domainVerificationTimer = null;
  let domainVerificationRunning = false;
  const domainFailureStreak = new Map();
  const DOMAIN_DOWNGRADE_THRESHOLD = 3;
  const refreshPendingOrganizationDomains = async () => {
    if (domainVerificationRunning) return;
    domainVerificationRunning = true;
    try {
      const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
      const domains = await all(db, `SELECT od.*,o.status AS organization_status FROM organization_domains od
        JOIN organizations o ON o.id=od.organization_id WHERE o.status='ACTIVE'
        AND (od.last_checked_at IS NULL OR od.last_checked_at<? OR od.status<>'VERIFIED')
        ORDER BY COALESCE(od.last_checked_at,'') ASC LIMIT 25`, [staleBefore]);
      for (const domain of domains) {
        if (isPlatformManagedSubdomain(domain.hostname)) continue;
        const checkedAt = nowIso();
        const result = await verifyOrganizationDomain(domain);
        if (result.status === 'VERIFIED') {
          domainFailureStreak.delete(domain.id);
          await run(db, `UPDATE organization_domains SET status='VERIFIED',last_error=NULL,verified_at=COALESCE(verified_at,?),last_checked_at=?,updated_at=? WHERE id=?`, [
            checkedAt, checkedAt, checkedAt, domain.id
          ]);
        } else if (domain.status === 'VERIFIED') {
          const streak = (domainFailureStreak.get(domain.id) || 0) + 1;
          domainFailureStreak.set(domain.id, streak);
          if (streak >= DOMAIN_DOWNGRADE_THRESHOLD) {
            domainFailureStreak.delete(domain.id);
            await run(db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=NULL,last_checked_at=?,updated_at=? WHERE id=?`, [
              result.status, result.lastError, checkedAt, checkedAt, domain.id
            ]);
          } else {
            await run(db, `UPDATE organization_domains SET last_checked_at=?,updated_at=? WHERE id=?`, [checkedAt, checkedAt, domain.id]);
          }
        } else {
          await run(db, `UPDATE organization_domains SET status=?,last_error=?,verified_at=NULL,last_checked_at=?,updated_at=? WHERE id=?`, [
            result.status, result.lastError, checkedAt, checkedAt, domain.id
          ]);
        }
      }
    } catch (error) {
      console.error('[TechPlay][DOMAIN_AUTO_VERIFY]', error);
    } finally {
      domainVerificationRunning = false;
    }
  };
  if (process.env.NODE_ENV === 'production' && options.domainAutoVerify !== false) {
    domainVerificationTimer = setInterval(() => void refreshPendingOrganizationDomains(), 60_000);
    domainVerificationTimer.unref?.();
    void refreshPendingOrganizationDomains();
  }
  let dynamicTemplatesTimer = null;
  let dynamicTemplatesRunning = false;
  const runDynamicTemplatesAutoRefresh = async (opts = {}) => {
    if (dynamicTemplatesRunning || typeof routeContext.refreshDynamicContentTemplates !== 'function') return { skipped: true };
    dynamicTemplatesRunning = true;
    try {
      return await routeContext.refreshDynamicContentTemplates(opts);
    } catch (error) {
      console.error('[TechPlay][DYNAMIC_TEMPLATES_AUTO_REFRESH]', error);
      return { checked: 0, refreshed: 0, unchanged: 0, failed: 1 };
    } finally {
      dynamicTemplatesRunning = false;
    }
  };
  if (options.dbPath !== ':memory:' && options.dynamicTemplatesAutoRefresh !== false) {
    const refreshIntervalMs = Math.max(60_000, Number(options.dynamicTemplatesRefreshMs || process.env.DYNAMIC_TEMPLATES_REFRESH_MS || 15 * 60_000));
    dynamicTemplatesTimer = setInterval(() => void runDynamicTemplatesAutoRefresh({ maxAgeMs: refreshIntervalMs }), refreshIntervalMs);
    dynamicTemplatesTimer.unref?.();
  }
  const campaignSchedule = startCampaignSchedule(db, { automatic: options.dbPath !== ':memory:' });
  opsController.registerRoutes(app);
  opsController.startTimers();
  return {
    app,
    db,
    refreshDynamicContentTemplates: runDynamicTemplatesAutoRefresh,
    runOpsMaintenance: opsController.runMaintenance,
    activateDueCampaigns: campaignSchedule.check,
    close: async () => {
      opsController.stopTimers();
      await campaignSchedule.stop();
      if (domainVerificationTimer) clearInterval(domainVerificationTimer);
      if (dynamicTemplatesTimer) clearInterval(dynamicTemplatesTimer);
      if (typeof app.locals.buildWorker?.stop === 'function') app.locals.buildWorker.stop();
      if (sessionStore?.db?.close) await new Promise((resolve, reject) => sessionStore.db.close((error) => error ? reject(error) : resolve()));
      await closeDatabase(db);
    }
  };
}

async function start() {
  const { app, close } = await createApp({ seed: false });
  const server = app.listen(PORT, HOST, () => console.log(`[TechPlay] http://${HOST}:${PORT}`));
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[TechPlay] Recebido ${signal}, encerrando com segurança...`);
    server.close(async () => {
      try { await close(); } catch (err) { console.error('[TechPlay][Shutdown]', err); }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15_000).unref?.();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) start().catch((error) => { console.error('[TechPlay][Startup]', error); process.exitCode = 1; });

module.exports = { ACTIVATION_TTL_MS, createApp, playerState };
