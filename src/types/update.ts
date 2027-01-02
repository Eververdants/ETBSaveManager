/**
 * Update system types
 * Types for app update checking and download progress.
 */

/** Information about an available update */
export interface UpdateInfo {
  version: string;
  date: string;
  body: string;
  prerelease: boolean;
  shouldUpdate: boolean;
  source: string;
}

/** Progress reported while downloading and installing an update */
export interface UpdateDownloadProgress {
  stage: "downloading" | "installing";
  downloadedBytes: number;
  contentLength: number | null;
}

/** Configuration for an update source */
export interface UpdateSourceConfig {
  name: string;
  releasesUrl: string;
}
