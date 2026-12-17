import { useMutation } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useStore } from 'jotai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  APPEND_DELIVERY_STUDIO_END_SCREEN_TO_VIDEO,
  ARCHIVE_DELIVERY_STUDIO_ASSET,
  ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  DRAFT_DELIVERY_STUDIO_END_SCREEN_PROMPT,
  GENERATE_DELIVERY_STUDIO_END_SCREEN_VIDEO,
  IMPORT_DELIVERY_STUDIO_PRODUCT_FROM_URL,
  REMOVE_DELIVERY_STUDIO_BRAND_LOGO,
  SET_DELIVERY_STUDIO_ASSET_APPROVED,
  UPSERT_DELIVERY_STUDIO_PRODUCT_KIT,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  estimateModelCredits,
  formatCredits,
  type StudioAssetDTO,
  type StudioBrandLogoDTO,
  type StudioJobDTO,
  type StudioModelSpecDTO,
  type StudioPresetDTO,
  type StudioProductKitDTO,
  type StudioReferenceVideoDTO,
  type StudioRoutingMode,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';
import { uploadStudioMultipart } from '@/delivery/studio/studio-upload';

const END_SCREEN_SAMPLE_TAG = 'end-screen-sample';
const LENGTH_OPTIONS = [2, 3, 4, 5, 6, 8, 10] as const;

const ACCENT_GRADIENTS: Record<string, string> = {
  slate: 'linear-gradient(135deg, #181a20 0%, #2f3542 100%)',
  amber: 'linear-gradient(135deg, #271b0c 0%, #6b4512 100%)',
  iris: 'linear-gradient(135deg, #211c33 0%, #4b3d75 100%)',
  blue: 'linear-gradient(135deg, #102136 0%, #1d4e89 100%)',
  green: 'linear-gradient(135deg, #112921 0%, #1f5c45 100%)',
};

const StyledLayout = styled.div`
  align-items: start;
  display: grid;
  gap: 20px;
  grid-template-columns: minmax(360px, 460px) minmax(0, 1fr);

  @media (max-width: 1080px) {
    grid-template-columns: 1fr;
  }
`;

const StyledBuilderColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const StyledSectionCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
`;

const StyledCardHeader = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: space-between;
`;

const StyledStepTitle = styled.div`
  align-items: center;
  display: flex;
  gap: 7px;
  min-width: 0;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13px;
    font-weight: 600;
  }
`;

const StyledStepNumber = styled.span`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  display: inline-flex;
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  height: 18px;
  justify-content: center;
  width: 18px;
`;

const StyledBadge = styled.span`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  white-space: nowrap;

  &[data-tone='green'] {
    background: ${themeCssVariables.color.transparent.green2};
    border-color: ${themeCssVariables.color.green5};
    color: ${themeCssVariables.color.green};
  }

  &[data-tone='blue'] {
    background: ${themeCssVariables.color.transparent.blue2};
    border-color: ${themeCssVariables.color.blue5};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledLogoRow = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 10px;
  display: flex;
  gap: 12px;
  padding: 10px;
`;

const StyledLogoThumb = styled.div`
  align-items: center;
  background-color: #1a1c22;
  background-image:
    linear-gradient(45deg, rgba(255, 255, 255, 0.06) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(255, 255, 255, 0.06) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(255, 255, 255, 0.06) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(255, 255, 255, 0.06) 75%);
  background-position: 0 0, 0 5px, 5px -5px, -5px 0;
  background-size: 10px 10px;
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  display: flex;
  flex-shrink: 0;
  height: 48px;
  justify-content: center;
  overflow: hidden;
  padding: 5px;
  width: 48px;

  img {
    max-height: 100%;
    max-width: 100%;
    object-fit: contain;
  }
`;

const StyledLogoMeta = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
  }
`;

const StyledLogoActions = styled.div`
  align-items: center;
  display: flex;
  gap: 6px;
`;

const StyledUploadDropzone = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px dashed ${themeCssVariables.border.color.strong};
  border-radius: 10px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  padding: 14px 12px;
  text-align: center;
  transition: border-color 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.primary};
  }

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    font-weight: 600;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
  }

  input {
    display: none;
  }
`;

const StyledMiniUploadLabel = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 4px;
  padding: 5px 9px;
  white-space: nowrap;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  input {
    display: none;
  }
`;

const StyledGhostButton = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 4px;
  justify-content: center;
  padding: 5px 9px;
  white-space: nowrap;

  &:hover:not(:disabled) {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  &[data-active='true'] {
    background: ${themeCssVariables.color.transparent.blue2};
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }

  &[data-danger='true'] {
    border-color: ${themeCssVariables.color.red};
    color: ${themeCssVariables.color.red};
  }
`;

const StyledSampleVideoGrid = styled.div`
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
`;

const StyledSampleVideoCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 9px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  transition: border-color 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.border.color.strong};
  }

  &[data-selected='true'] {
    border-color: ${themeCssVariables.color.blue};
    box-shadow: 0 0 0 1px ${themeCssVariables.color.blue};
  }
`;

const StyledSampleVideoThumb = styled.div`
  aspect-ratio: 9 / 12;
  background: #0d0e12;
  overflow: hidden;
  position: relative;
  width: 100%;

  video,
  img {
    display: block;
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledDurationTag = styled.span`
  background: rgba(0, 0, 0, 0.72);
  border-radius: 5px;
  bottom: 5px;
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 5px;
  position: absolute;
  right: 5px;
`;

const StyledSampleDeleteBtn = styled.button`
  align-items: center;
  background: rgba(0, 0, 0, 0.7);
  border: none;
  border-radius: 5px;
  color: #ffffff;
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  height: 20px;
  justify-content: center;
  position: absolute;
  right: 5px;
  top: 5px;
  width: 20px;

  &:hover {
    background: #dc2626;
  }
`;

const StyledSampleVideoCaption = styled.div`
  color: ${themeCssVariables.font.color.primary};
  font-size: 11px;
  font-weight: 600;
  overflow: hidden;
  padding: 5px 7px;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const StyledStyleGrid = styled.div`
  display: grid;
  gap: 8px;
  grid-template-columns: 1fr 1fr;
`;

const StyledStyleCard = styled.button`
  align-items: flex-start;
  background: ${themeCssVariables.background.primary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 9px;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 10px;
  text-align: left;
  transition: border-color 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.border.color.strong};
  }

  &[data-selected='true'] {
    border-color: ${themeCssVariables.color.blue};
    box-shadow: 0 0 0 1px ${themeCssVariables.color.blue};
  }

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    font-weight: 600;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    display: -webkit-box;
    font-size: 10.5px;
    line-height: 1.35;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
`;

const StyledStyleSwatch = styled.div`
  border-radius: 5px;
  height: 6px;
  width: 28px;
`;

const StyledInlineRow = styled.div`
  align-items: center;
  display: flex;
  gap: 7px;

  select,
  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-family: inherit;
    font-size: 12px;
    min-width: 0;
    padding: 7px 9px;
  }
`;

const StyledUrlForm = styled.form`
  display: flex;
  gap: 6px;

  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    min-width: 0;
    padding: 7px 9px;
  }

  button {
    background: ${themeCssVariables.font.color.primary};
    border: none;
    border-radius: 8px;
    color: ${themeCssVariables.font.color.inverted};
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    padding: 0 12px;
    white-space: nowrap;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }
  }
`;

const StyledThumbStrip = styled.div`
  display: grid;
  gap: 7px;
  grid-template-columns: repeat(auto-fill, minmax(66px, 1fr));
`;

const StyledProductThumb = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 8px;
  cursor: pointer;
  overflow: hidden;
  padding: 0;
  position: relative;

  &[data-included='true'] {
    border-color: ${themeCssVariables.color.blue};
  }

  &[data-included='false'] {
    opacity: 0.38;
  }

  img {
    aspect-ratio: 1 / 1;
    display: block;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledThumbIndex = styled.span`
  background: rgba(0, 0, 0, 0.72);
  border-radius: 4px;
  color: #ffffff;
  font-size: 9px;
  font-weight: 700;
  left: 4px;
  padding: 1px 5px;
  position: absolute;
  top: 4px;
`;

const StyledPromptTextarea = styled.textarea`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 9px;
  color: ${themeCssVariables.font.color.primary};
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  min-height: 78px;
  padding: 10px 11px;
  resize: vertical;
  width: 100%;
  box-sizing: border-box;

  &:focus {
    border-color: ${themeCssVariables.font.color.primary};
    outline: none;
  }
`;

const StyledLengthBar = styled.div`
  display: grid;
  gap: 5px;
  grid-template-columns: repeat(7, 1fr);
`;

const StyledLengthPill = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 7px 0;
  transition: all 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.primary};
  }

  &[data-active='true'] {
    background: ${themeCssVariables.font.color.primary};
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.inverted};
  }
`;

const StyledCompactSettings = styled.div`
  display: grid;
  gap: 7px;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 0.9fr) minmax(0, 0.9fr) auto;

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    font-size: 11.5px;
    min-width: 0;
    padding: 6px 8px;
  }
`;

const StyledPrimaryCta = styled.button`
  align-items: center;
  background: ${themeCssVariables.font.color.primary};
  border: none;
  border-radius: 10px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: pointer;
  display: flex;
  font-size: 13px;
  font-weight: 600;
  gap: 8px;
  justify-content: center;
  padding: 12px 16px;
  width: 100%;

  &:hover:not(:disabled) {
    opacity: 0.92;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`;

const StyledBanner = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 9px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 12px;
  padding: 9px 11px;

  &[data-tone='error'] {
    background: ${themeCssVariables.color.transparent.red2};
    border-color: ${themeCssVariables.color.red};
    color: ${themeCssVariables.color.red};
  }

  &[data-tone='success'] {
    background: ${themeCssVariables.color.transparent.green2};
    border-color: ${themeCssVariables.color.green};
    color: ${themeCssVariables.color.green};
  }
`;

const StyledGalleryColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const StyledAppendBar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: space-between;
  padding: 11px 14px;

  label {
    align-items: center;
    color: ${themeCssVariables.font.color.secondary};
    display: flex;
    flex: 1;
    font-size: 12px;
    font-weight: 600;
    gap: 8px;
    min-width: 220px;
  }

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    font-weight: 500;
    min-width: 0;
    padding: 6px 9px;
  }
`;

const StyledProgressCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.color.blue5};
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 14px;
`;

const StyledProgressTrack = styled.div`
  background: ${themeCssVariables.background.tertiary};
  border-radius: 999px;
  height: 5px;
  overflow: hidden;
  width: 100%;
`;

const StyledProgressFill = styled.div`
  background: ${themeCssVariables.color.blue};
  height: 100%;
  transition: width 240ms ease;
`;

const StyledVideoGrid = styled.div`
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
`;

const StyledOutputCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const StyledOutputMedia = styled.div`
  aspect-ratio: 9 / 14;
  background: #0d0e12;
  max-height: 320px;
  overflow: hidden;
  position: relative;
  width: 100%;

  video,
  img {
    display: block;
    height: 100%;
    object-fit: contain;
    width: 100%;
  }
`;

const StyledOutputBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
`;

const StyledOutputTitle = styled.div`
  align-items: center;
  display: flex;
  gap: 6px;
  justify-content: space-between;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const StyledActionRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledEmptyBox = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 44px 20px;
  text-align: center;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13px;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 12px;
  }
`;

const StyledHelperText = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 11px;
  line-height: 1.35;
`;

const StyledAiPromptBox = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.color.blue5};
  border-radius: 9px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 10px;
`;

const StyledLegacyDetails = styled.details`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 10px;
  padding: 10px 14px;

  summary {
    color: ${themeCssVariables.font.color.secondary};
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
  }
`;

const readVideoClientMeta = (
  file: File,
): Promise<{ durationSec?: number; width?: number; height?: number }> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };
    video.onloadedmetadata = () => {
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 100) / 100
          : undefined;
      const width = video.videoWidth || undefined;
      const height = video.videoHeight || undefined;
      cleanup();
      resolve({ durationSec, width, height });
    };
    video.onerror = () => {
      cleanup();
      resolve({});
    };
    video.src = url;
  });

type DeliveryStudioEndScreensStageProps = {
  companyId: string | null;
  companyName: string;
  projectId: string | null;
  brandLogo: StudioBrandLogoDTO | null;
  videoModels: StudioModelSpecDTO[];
  defaultVideoModel: string;
  routingMode: StudioRoutingMode;
  presets: StudioPresetDTO[];
  sampleVideos: StudioReferenceVideoDTO[];
  productKits: StudioProductKitDTO[];
  activeProductKitId: string | null;
  activeProductAssetIds: string[];
  endScreenImages: StudioAssetDTO[];
  endScreenVideos: StudioAssetDTO[];
  generatedVideos: StudioAssetDTO[];
  activeJobs: StudioJobDTO[];
  selectedVideoAssetId: string | null;
  onRefetch: () => Promise<unknown>;
  onSelectProductKit?: (kitId: string | null, assetIds: string[]) => void;
  onCreatedAppendedVideo?: (assetId: string) => void;
};

export const DeliveryStudioEndScreensStage = ({
  companyId,
  companyName,
  projectId,
  brandLogo,
  videoModels,
  defaultVideoModel,
  routingMode,
  presets,
  sampleVideos,
  productKits,
  activeProductKitId,
  activeProductAssetIds,
  endScreenImages,
  endScreenVideos,
  generatedVideos,
  activeJobs,
  selectedVideoAssetId,
  onRefetch,
  onSelectProductKit,
  onCreatedAppendedVideo,
}: DeliveryStudioEndScreensStageProps) => {
  const store = useStore();

  const stylePresets = useMemo(
    () => presets.filter((p) => p.kind === 'END_SCREEN'),
    [presets],
  );

  // 1) Brand Logo state
  const [useBrandLogo, setUseBrandLogo] = useState<boolean>(true);
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);

  // 2) Sample End Screen Style state (Sample Video OR Starter Style)
  const [selectedSampleVideoId, setSelectedSampleVideoId] = useState<
    string | null
  >(null);
  const [selectedStylePresetId, setSelectedStylePresetId] = useState<
    string | null
  >(stylePresets[0]?.id ?? null);
  const [uploadingSample, setUploadingSample] = useState<boolean>(false);
  const [uploadSamplePct, setUploadSamplePct] = useState<number>(0);

  // 3) Product state (auto-synced from AI Video)
  const targetVideo = useMemo(
    () =>
      generatedVideos.find((v) => v.id === selectedVideoAssetId) ??
      generatedVideos[0] ??
      null,
    [generatedVideos, selectedVideoAssetId],
  );
  const initialSyncedKitId =
    activeProductKitId ?? targetVideo?.productKitId ?? productKits[0]?.id ?? null;

  const [selectedProductKitId, setSelectedProductKitId] = useState<
    string | null
  >(initialSyncedKitId);
  const [includedProductAssetIds, setIncludedProductAssetIds] = useState<
    string[]
  >(activeProductAssetIds);
  const [productUrlInput, setProductUrlInput] = useState<string>('');
  const [importingUrl, setImportingUrl] = useState<boolean>(false);
  const [uploadingProductPhoto, setUploadingProductPhoto] =
    useState<boolean>(false);

  // 4) Single Promo / CTA Prompt + optional AI drafted full prompt
  const [promoPrompt, setPromoPrompt] = useState<string>('');
  const [draftedPrompt, setDraftedPrompt] = useState<string>('');
  const [draftSummary, setDraftSummary] = useState<string | null>(null);

  // 5) End Screen Length & Model settings
  const [durationSec, setDurationSec] = useState<number>(4);
  const [videoModelKey, setVideoModelKey] = useState<string>(
    defaultVideoModel || videoModels[0]?.key || 'seedance-2.5',
  );
  const [aspectRatio, setAspectRatio] = useState<string>('9:16');
  const [resolution, setResolution] = useState<string>('720p');
  const [generateAudio, setGenerateAudio] = useState<boolean>(false);

  // Append target + UI feedback
  const [appendTargetVideoId, setAppendTargetVideoId] = useState<string>(
    selectedVideoAssetId || generatedVideos[0]?.id || '',
  );
  const [appendingAssetId, setAppendingAssetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedPromptAssetId, setExpandedPromptAssetId] = useState<
    string | null
  >(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  const prevSyncedKitRef = useRef<string | null>(initialSyncedKitId);

  // Keep synced with active AI Video product when the user switches product in Step 1/2
  useEffect(() => {
    const nextSynced =
      activeProductKitId ??
      targetVideo?.productKitId ??
      productKits[0]?.id ??
      null;
    if (nextSynced && nextSynced !== prevSyncedKitRef.current) {
      prevSyncedKitRef.current = nextSynced;
      setSelectedProductKitId(nextSynced);
      if (nextSynced === activeProductKitId && activeProductAssetIds.length > 0) {
        setIncludedProductAssetIds(activeProductAssetIds);
      } else {
        const kit = productKits.find((k) => k.id === nextSynced);
        setIncludedProductAssetIds(kit?.assets.map((a) => a.id) ?? []);
      }
    }
  }, [activeProductKitId, activeProductAssetIds, targetVideo?.productKitId, productKits]);

  useEffect(() => {
    if (!selectedStylePresetId && !selectedSampleVideoId && stylePresets[0]?.id) {
      setSelectedStylePresetId(stylePresets[0].id);
    }
  }, [stylePresets, selectedStylePresetId, selectedSampleVideoId]);

  useEffect(() => {
    if (selectedVideoAssetId) {
      setAppendTargetVideoId(selectedVideoAssetId);
    } else if (!appendTargetVideoId && generatedVideos[0]?.id) {
      setAppendTargetVideoId(generatedVideos[0].id);
    }
  }, [selectedVideoAssetId, generatedVideos, appendTargetVideoId]);

  const selectedProductKit = useMemo(
    () => productKits.find((k) => k.id === selectedProductKitId) ?? null,
    [productKits, selectedProductKitId],
  );

  const effectiveIncludedAssetIds = useMemo(() => {
    if (!selectedProductKit) return [];
    const validIds = new Set(selectedProductKit.assets.map((a) => a.id));
    const filtered = includedProductAssetIds.filter((id) => validIds.has(id));
    return filtered.length > 0
      ? filtered
      : selectedProductKit.assets.map((a) => a.id);
  }, [selectedProductKit, includedProductAssetIds]);

  const selectedVideoModel = useMemo(
    () => videoModels.find((m) => m.key === videoModelKey) ?? videoModels[0],
    [videoModels, videoModelKey],
  );

  const availableResolutions = useMemo(() => {
    const list =
      selectedVideoModel?.capabilities.resolutions ??
      selectedVideoModel?.capabilities.supportsResolutions ??
      ['720p', '1080p'];
    return list.length > 0 ? list : ['720p', '1080p'];
  }, [selectedVideoModel]);

  useEffect(() => {
    if (!availableResolutions.includes(resolution)) {
      setResolution(
        selectedVideoModel?.capabilities.defaultResolution ||
          availableResolutions[0] ||
          '720p',
      );
    }
  }, [availableResolutions, resolution, selectedVideoModel]);

  const selectedSampleVideo = useMemo(
    () => sampleVideos.find((v) => v.id === selectedSampleVideoId) ?? null,
    [sampleVideos, selectedSampleVideoId],
  );

  const minModelDuration = selectedVideoModel?.capabilities.minDurationSec ?? 4;
  const billedDurationSec = Math.max(minModelDuration, Math.ceil(durationSec));
  const estimatedCredits = useMemo(
    () =>
      estimateModelCredits(selectedVideoModel, {
        resolution,
        durationSec: billedDurationSec,
        referenceVideoDurationSec:
          selectedSampleVideo?.mediaMeta?.durationSec ?? null,
        provider: routingMode === 'KIE_ONLY' ? 'kie' : 'wavespeed',
      }),
    [
      selectedVideoModel,
      resolution,
      billedDurationSec,
      selectedSampleVideo,
      routingMode,
    ],
  );

  const [removeBrandLogoMutation, { loading: removingLogo }] = useMutation(
    REMOVE_DELIVERY_STUDIO_BRAND_LOGO,
  );
  const [importProductFromUrlMutation] = useMutation<{
    importDeliveryStudioProductFromUrl?: {
      productKit: StudioProductKitDTO;
      importedCount: number;
    };
  }>(IMPORT_DELIVERY_STUDIO_PRODUCT_FROM_URL);
  const [upsertProductKitMutation] = useMutation<{
    upsertDeliveryStudioProductKit?: { id: string };
  }>(UPSERT_DELIVERY_STUDIO_PRODUCT_KIT);
  const [draftPromptMutation, { loading: draftingPrompt }] = useMutation<{
    draftDeliveryStudioEndScreenPrompt?: {
      prompt: string;
      source: string;
      summary: string;
    };
  }>(DRAFT_DELIVERY_STUDIO_END_SCREEN_PROMPT);
  const [generateEndScreenVideoMutation, { loading: queueingVideo }] =
    useMutation(GENERATE_DELIVERY_STUDIO_END_SCREEN_VIDEO);
  const [appendEndScreenMutation, { loading: stitchingVideo }] = useMutation(
    APPEND_DELIVERY_STUDIO_END_SCREEN_TO_VIDEO,
  );
  const [archiveReferenceVideoMutation] = useMutation(
    ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  );
  const [setAssetApprovedMutation] = useMutation(
    SET_DELIVERY_STUDIO_ASSET_APPROVED,
  );
  const [archiveAssetMutation] = useMutation(ARCHIVE_DELIVERY_STUDIO_ASSET);

  const activeEndScreenJobs = useMemo(
    () =>
      activeJobs.filter(
        (j) =>
          (j.jobKind === 'END_SCREEN_VIDEO' ||
            j.jobKind === 'END_SCREEN_IMAGE') &&
          !['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status),
      ),
    [activeJobs],
  );

  // ---- Handlers ----

  const handleUploadBrandLogo = async (file: File) => {
    if (!companyId) return;
    setStatusMessage(null);
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('companyId', companyId);
      await uploadStudioMultipart({
        store,
        endpointPath: '/portal/delivery-studio/brand-logo/upload',
        formData,
      });
      setUseBrandLogo(true);
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: `Saved logo for ${companyName || 'this brand'}. It will stay connected automatically.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Logo upload failed.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveBrandLogo = async () => {
    if (!companyId) return;
    setStatusMessage(null);
    try {
      await removeBrandLogoMutation({ variables: { companyId } });
      await onRefetch();
      setStatusMessage({
        tone: 'info',
        text: `Removed saved logo for ${companyName || 'this brand'}.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not remove logo.',
      });
    }
  };

  const handleUploadSampleVideo = async (file: File) => {
    setStatusMessage(null);
    setUploadingSample(true);
    setUploadSamplePct(0);
    try {
      const meta = await readVideoClientMeta(file);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', file.name.replace(/\.[^.]+$/, ''));
      formData.append('tags', END_SCREEN_SAMPLE_TAG);
      if (meta.durationSec) {
        formData.append('durationSec', String(meta.durationSec));
      }
      if (meta.width) formData.append('width', String(meta.width));
      if (meta.height) formData.append('height', String(meta.height));

      const uploaded = await uploadStudioMultipart<StudioReferenceVideoDTO>({
        store,
        endpointPath: '/portal/delivery-studio/reference-videos/upload',
        formData,
        onProgress: setUploadSamplePct,
      });
      await onRefetch();
      if (uploaded?.id) {
        setSelectedSampleVideoId(uploaded.id);
        setSelectedStylePresetId(null);
      }
      setStatusMessage({
        tone: 'success',
        text: 'Sample end-screen video added and selected.',
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not upload sample end-screen video.',
      });
    } finally {
      setUploadingSample(false);
      setUploadSamplePct(0);
    }
  };

  const handleDeleteSampleVideo = async (videoId: string) => {
    setStatusMessage(null);
    try {
      await archiveReferenceVideoMutation({ variables: { id: videoId } });
      if (selectedSampleVideoId === videoId) {
        setSelectedSampleVideoId(null);
        if (stylePresets[0]?.id) setSelectedStylePresetId(stylePresets[0].id);
      }
      await onRefetch();
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Could not delete sample video.',
      });
    }
  };

  const handleFetchProductUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = productUrlInput.trim();
    if (!companyId || !url) return;
    setStatusMessage(null);
    setImportingUrl(true);
    try {
      const res = await importProductFromUrlMutation({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            url,
            maxImages: 8,
          },
        },
      });
      const imported = res.data?.importDeliveryStudioProductFromUrl;
      if (imported?.productKit) {
        const ids = imported.productKit.assets.map((a) => a.id);
        setSelectedProductKitId(imported.productKit.id);
        setIncludedProductAssetIds(ids);
        prevSyncedKitRef.current = imported.productKit.id;
        onSelectProductKit?.(imported.productKit.id, ids);
        setProductUrlInput('');
        await onRefetch();
        setStatusMessage({
          tone: 'success',
          text: `Fetched ${imported.importedCount} image${imported.importedCount === 1 ? '' : 's'} for "${imported.productKit.name}".`,
        });
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not fetch product images from that URL.',
      });
    } finally {
      setImportingUrl(false);
    }
  };

  const handleUploadProductPhoto = async (files: File[]) => {
    if (!companyId || files.length === 0) return;
    setStatusMessage(null);
    setUploadingProductPhoto(true);
    try {
      let targetKitId = selectedProductKit?.id;
      let nextIdx = selectedProductKit?.assets.length ?? 0;
      if (!targetKitId) {
        const created = await upsertProductKitMutation({
          variables: {
            input: {
              companyId,
              projectId: projectId ?? null,
              name: files[0].name.replace(/\.[^.]+$/, '') || 'Product',
            },
          },
        });
        targetKitId = created.data?.upsertDeliveryStudioProductKit?.id;
      }
      if (!targetKitId) throw new Error('Could not create product kit.');
      let latest: StudioProductKitDTO | null = null;
      for (const file of files) {
        nextIdx += 1;
        const formData = new FormData();
        formData.append('file', file);
        formData.append('role', nextIdx === 1 ? 'FRONT' : 'DETAIL');
        formData.append('label', `Image ${nextIdx}`);
        latest = await uploadStudioMultipart<StudioProductKitDTO>({
          store,
          endpointPath: `/portal/delivery-studio/product-kits/${targetKitId}/assets/upload`,
          formData,
        });
      }
      if (latest?.id) {
        const ids = latest.assets.map((a) => a.id);
        setSelectedProductKitId(latest.id);
        setIncludedProductAssetIds(ids);
        prevSyncedKitRef.current = latest.id;
        onSelectProductKit?.(latest.id, ids);
      }
      await onRefetch();
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Photo upload failed.',
      });
    } finally {
      setUploadingProductPhoto(false);
    }
  };

  const handleToggleProductAsset = (assetId: string) => {
    if (!selectedProductKit) return;
    const current = effectiveIncludedAssetIds;
    const exists = current.includes(assetId);
    const next = exists
      ? current.filter((id) => id !== assetId)
      : [...current, assetId];
    if (next.length === 0) return;
    setIncludedProductAssetIds(next);
    onSelectProductKit?.(selectedProductKit.id, next);
  };

  const handleDraftSmartPrompt = async () => {
    if (!companyId) return;
    setStatusMessage(null);
    try {
      const res = await draftPromptMutation({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            useBrandLogo: Boolean(brandLogo && useBrandLogo),
            sampleVideoId: selectedSampleVideoId,
            stylePresetId: selectedStylePresetId,
            productKitId: selectedProductKit?.id ?? null,
            productAssetIds:
              selectedProductKit && effectiveIncludedAssetIds.length > 0
                ? effectiveIncludedAssetIds
                : undefined,
            promoPrompt: promoPrompt.trim() || undefined,
            durationSec,
            modelKey: selectedVideoModel?.key,
          },
        },
      });
      const result = res.data?.draftDeliveryStudioEndScreenPrompt;
      if (result?.prompt) {
        setDraftedPrompt(result.prompt);
        setDraftSummary(result.summary || 'AI prompt ready.');
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Could not draft AI prompt.',
      });
    }
  };

  const handleGenerateEndScreen = async () => {
    if (!companyId || !selectedVideoModel) {
      setStatusMessage({
        tone: 'error',
        text: 'Select a brand in the top bar first.',
      });
      return;
    }
    setStatusMessage(null);
    try {
      await generateEndScreenVideoMutation({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            useBrandLogo: Boolean(brandLogo && useBrandLogo),
            sampleVideoId: selectedSampleVideoId,
            stylePresetId: selectedStylePresetId,
            productKitId: selectedProductKit?.id ?? null,
            productAssetIds:
              selectedProductKit && effectiveIncludedAssetIds.length > 0
                ? effectiveIncludedAssetIds
                : undefined,
            promoPrompt: promoPrompt.trim() || undefined,
            compiledPromptOverride: draftedPrompt.trim() || undefined,
            modelKey: selectedVideoModel.key,
            routingMode,
            durationSec,
            aspectRatio,
            resolution,
            generateAudio,
          },
        },
      });
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: `Rendering ${durationSec}s end screen video — it will appear on the right once ready.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not queue end screen video.',
      });
    }
  };

  const handleAppendToVideo = async (
    endScreenAsset: StudioAssetDTO,
    isStill = false,
  ) => {
    if (!companyId || !appendTargetVideoId) {
      setStatusMessage({
        tone: 'error',
        text: 'Select a target AI Video at the top of the gallery first.',
      });
      return;
    }
    setStatusMessage(null);
    setAppendingAssetId(endScreenAsset.id);
    try {
      const res = await appendEndScreenMutation({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            videoAssetId: appendTargetVideoId,
            endScreenAssetId: endScreenAsset.id,
            ...(isStill ? { holdDurationSec: Math.min(6, durationSec) } : {}),
          },
        },
      });
      const createdId = (
        res.data as {
          appendDeliveryStudioEndScreenToVideo?: { asset?: { id?: string } };
        }
      )?.appendDeliveryStudioEndScreenToVideo?.asset?.id;
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: 'End screen stitched onto your video! Ready in Text Hooks & Drive.',
      });
      if (createdId && onCreatedAppendedVideo) {
        onCreatedAppendedVideo(createdId);
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not append end screen to video.',
      });
    } finally {
      setAppendingAssetId(null);
    }
  };

  const isSyncedWithAiVideo = Boolean(
    selectedProductKit &&
      (selectedProductKit.id === activeProductKitId ||
        selectedProductKit.id === targetVideo?.productKitId),
  );

  return (
    <StyledLayout>
      {/* ===================== LEFT COLUMN: 3-INPUT COMPOSER ===================== */}
      <StyledBuilderColumn>
        {statusMessage && (
          <StyledBanner data-tone={statusMessage.tone}>
            {statusMessage.text}
          </StyledBanner>
        )}

        {/* INPUT 1: BRAND LOGO (CONNECTED TO SELECTED TOP-BAR BRAND) */}
        <StyledSectionCard>
          <StyledCardHeader>
            <StyledStepTitle>
              <StyledStepNumber>1</StyledStepNumber>
              <strong>Brand Logo</strong>
            </StyledStepTitle>
            {brandLogo ? (
              <StyledBadge data-tone="green">
                Connected · {companyName || 'Brand'}
              </StyledBadge>
            ) : (
              <StyledBadge>{companyName || 'Brand'}</StyledBadge>
            )}
          </StyledCardHeader>

          {brandLogo ? (
            <StyledLogoRow>
              <StyledLogoThumb>
                <img
                  src={studioMediaUrl(brandLogo.logoPath)}
                  alt={`${companyName} logo`}
                />
              </StyledLogoThumb>
              <StyledLogoMeta>
                <strong>{brandLogo.fileName}</strong>
                <span>
                  {useBrandLogo
                    ? 'Included as @image1 in end screen'
                    : 'Paused for this generation'}
                </span>
              </StyledLogoMeta>
              <StyledLogoActions>
                <StyledGhostButton
                  type="button"
                  data-active={useBrandLogo}
                  onClick={() => setUseBrandLogo((v) => !v)}
                >
                  {useBrandLogo ? 'On' : 'Off'}
                </StyledGhostButton>
                <StyledMiniUploadLabel>
                  {uploadingLogo ? '…' : 'Replace'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingLogo || !companyId}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleUploadBrandLogo(f);
                    }}
                  />
                </StyledMiniUploadLabel>
                <StyledGhostButton
                  type="button"
                  disabled={removingLogo}
                  title="Remove saved brand logo"
                  onClick={() => void handleRemoveBrandLogo()}
                >
                  ×
                </StyledGhostButton>
              </StyledLogoActions>
            </StyledLogoRow>
          ) : (
            <StyledUploadDropzone>
              <strong>
                {uploadingLogo
                  ? 'Uploading logo…'
                  : `+ Upload ${companyName || 'Brand'} Logo`}
              </strong>
              <span>PNG, JPG or WebP · Saved permanently for this brand</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadingLogo || !companyId}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleUploadBrandLogo(f);
                }}
              />
            </StyledUploadDropzone>
          )}
        </StyledSectionCard>

        {/* INPUT 2: SAMPLE END SCREEN STYLE (SAMPLE VIDEOS + STARTER STYLES) */}
        <StyledSectionCard>
          <StyledCardHeader>
            <StyledStepTitle>
              <StyledStepNumber>2</StyledStepNumber>
              <strong>Sample End Screen Style</strong>
            </StyledStepTitle>
            <StyledMiniUploadLabel>
              {uploadingSample
                ? `Uploading ${uploadSamplePct}%…`
                : '+ Upload Sample Video'}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                disabled={uploadingSample}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleUploadSampleVideo(f);
                }}
              />
            </StyledMiniUploadLabel>
          </StyledCardHeader>

          {sampleVideos.length > 0 && (
            <>
              <StyledHelperText>
                Uploaded sample videos (recreates exact pacing & motion via
                @video1)
              </StyledHelperText>
              <StyledSampleVideoGrid>
                {sampleVideos.map((vid) => {
                  const isSelected = selectedSampleVideoId === vid.id;
                  return (
                    <StyledSampleVideoCard
                      key={vid.id}
                      data-selected={isSelected}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedSampleVideoId(null);
                          if (!selectedStylePresetId && stylePresets[0]?.id) {
                            setSelectedStylePresetId(stylePresets[0].id);
                          }
                        } else {
                          setSelectedSampleVideoId(vid.id);
                          setSelectedStylePresetId(null);
                        }
                      }}
                    >
                      <StyledSampleVideoThumb>
                        <video
                          src={studioMediaUrl(vid.streamPath)}
                          poster={
                            vid.thumbnailPath
                              ? studioMediaUrl(vid.thumbnailPath)
                              : undefined
                          }
                          muted
                          loop
                          playsInline
                          preload={vid.thumbnailPath ? 'none' : 'metadata'}
                          onMouseEnter={(e) => {
                            void e.currentTarget.play().catch(() => undefined);
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.pause();
                            e.currentTarget.currentTime = 0;
                          }}
                        />
                        {vid.mediaMeta?.durationSec ? (
                          <StyledDurationTag>
                            {vid.mediaMeta.durationSec.toFixed(1)}s
                          </StyledDurationTag>
                        ) : null}
                        <StyledSampleDeleteBtn
                          type="button"
                          title="Delete sample video"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteSampleVideo(vid.id);
                          }}
                        >
                          ×
                        </StyledSampleDeleteBtn>
                      </StyledSampleVideoThumb>
                      <StyledSampleVideoCaption title={vid.title}>
                        {vid.title}
                      </StyledSampleVideoCaption>
                    </StyledSampleVideoCard>
                  );
                })}
              </StyledSampleVideoGrid>
            </>
          )}

          {stylePresets.length > 0 && (
            <>
              <StyledHelperText>
                {sampleVideos.length > 0
                  ? 'Or pick a built-in end screen style'
                  : 'Pick a style or upload your own sample end screen video'}
              </StyledHelperText>
              <StyledStyleGrid>
                {stylePresets.slice(0, 6).map((preset) => {
                  const isSelected =
                    !selectedSampleVideoId &&
                    selectedStylePresetId === preset.id;
                  const accent =
                    ACCENT_GRADIENTS[preset.configJson?.visualAccent || 'slate'] ||
                    ACCENT_GRADIENTS.slate;
                  return (
                    <StyledStyleCard
                      key={preset.id}
                      type="button"
                      data-selected={isSelected}
                      onClick={() => {
                        setSelectedSampleVideoId(null);
                        setSelectedStylePresetId(preset.id);
                      }}
                    >
                      <StyledStyleSwatch style={{ background: accent }} />
                      <strong>{preset.name}</strong>
                      <span>{preset.description}</span>
                    </StyledStyleCard>
                  );
                })}
              </StyledStyleGrid>
            </>
          )}
        </StyledSectionCard>

        {/* INPUT 3: PRODUCT (AUTO-SYNCED FROM AI VIDEO + PASTE URL) */}
        <StyledSectionCard>
          <StyledCardHeader>
            <StyledStepTitle>
              <StyledStepNumber>3</StyledStepNumber>
              <strong>Product</strong>
            </StyledStepTitle>
            {isSyncedWithAiVideo ? (
              <StyledBadge data-tone="blue">From AI Video</StyledBadge>
            ) : selectedProductKit ? (
              <StyledBadge>
                {effectiveIncludedAssetIds.length} photo
                {effectiveIncludedAssetIds.length === 1 ? '' : 's'}
              </StyledBadge>
            ) : (
              <StyledBadge>Optional</StyledBadge>
            )}
          </StyledCardHeader>

          <StyledInlineRow>
            <select
              value={selectedProductKitId ?? ''}
              onChange={(e) => {
                const nextId = e.target.value || null;
                setSelectedProductKitId(nextId);
                const kit = productKits.find((k) => k.id === nextId);
                const ids = kit?.assets.map((a) => a.id) ?? [];
                setIncludedProductAssetIds(ids);
                prevSyncedKitRef.current = nextId;
                onSelectProductKit?.(nextId, ids);
              }}
            >
              <option value="">No product (logo & text only)</option>
              {productKits.map((kit) => (
                <option key={kit.id} value={kit.id}>
                  {kit.name} ({kit.assets.length})
                </option>
              ))}
            </select>
            <StyledMiniUploadLabel>
              {uploadingProductPhoto ? '…' : '+ Photo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={uploadingProductPhoto || !companyId}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length > 0) void handleUploadProductPhoto(files);
                }}
              />
            </StyledMiniUploadLabel>
          </StyledInlineRow>

          <StyledUrlForm onSubmit={(e) => void handleFetchProductUrl(e)}>
            <input
              type="url"
              value={productUrlInput}
              onChange={(e) => setProductUrlInput(e.target.value)}
              placeholder="Paste product link to fetch images…"
              disabled={importingUrl || !companyId}
            />
            <button
              type="submit"
              disabled={importingUrl || !productUrlInput.trim() || !companyId}
            >
              {importingUrl ? 'Fetching…' : 'Fetch'}
            </button>
          </StyledUrlForm>

          {selectedProductKit && selectedProductKit.assets.length > 0 && (
            <StyledThumbStrip>
              {selectedProductKit.assets.map((asset, idx) => {
                const included = effectiveIncludedAssetIds.includes(asset.id);
                return (
                  <StyledProductThumb
                    key={asset.id}
                    type="button"
                    data-included={included}
                    title={
                      included
                        ? 'Included — click to exclude'
                        : 'Excluded — click to include'
                    }
                    onClick={() => handleToggleProductAsset(asset.id)}
                  >
                    <img
                      src={studioMediaUrl(asset.imagePath)}
                      alt={asset.label || `Product ${idx + 1}`}
                    />
                    <StyledThumbIndex>#{idx + 1}</StyledThumbIndex>
                  </StyledProductThumb>
                );
              })}
            </StyledThumbStrip>
          )}
        </StyledSectionCard>

        {/* SINGLE UNIFIED PROMO / CTA PROMPT + LENGTH + GENERATE */}
        <StyledSectionCard>
          <StyledCardHeader>
            <StyledStepTitle>
              <strong>Promo, Offer & CTA</strong>
            </StyledStepTitle>
            <StyledGhostButton
              type="button"
              disabled={draftingPrompt || !companyId}
              onClick={() => void handleDraftSmartPrompt()}
              title="Let AI inspect your logo, sample video, product photos & promo text to write a tailored video prompt"
            >
              {draftingPrompt ? 'Drafting…' : '✨ AI Draft Prompt'}
            </StyledGhostButton>
          </StyledCardHeader>

          <StyledPromptTextarea
            value={promoPrompt}
            onChange={(e) => {
              setPromoPrompt(e.target.value);
              if (draftedPrompt) {
                setDraftedPrompt('');
                setDraftSummary(null);
              }
            }}
            placeholder='Enter your promotion, discount code, website & CTA all in one — e.g. "Summer Drop · 25% OFF with code VIP25 · Free Shipping · Shop Now at brand.com"'
          />

          {draftedPrompt && (
            <StyledAiPromptBox>
              <StyledCardHeader>
                <StyledBadge data-tone="blue">
                  {draftSummary || 'AI Prompt Active'}
                </StyledBadge>
                <StyledGhostButton
                  type="button"
                  onClick={() => {
                    setDraftedPrompt('');
                    setDraftSummary(null);
                  }}
                >
                  Clear AI Draft
                </StyledGhostButton>
              </StyledCardHeader>
              <StyledPromptTextarea
                value={draftedPrompt}
                onChange={(e) => setDraftedPrompt(e.target.value)}
                style={{ minHeight: 96 }}
              />
            </StyledAiPromptBox>
          )}

          {/* Clean End Screen Length Control */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <StyledCardHeader>
              <StyledHelperText style={{ fontWeight: 600 }}>
                End Screen Length
              </StyledHelperText>
              <StyledBadge>{durationSec}s</StyledBadge>
            </StyledCardHeader>
            <StyledLengthBar>
              {LENGTH_OPTIONS.map((sec) => (
                <StyledLengthPill
                  key={sec}
                  type="button"
                  data-active={durationSec === sec}
                  onClick={() => setDurationSec(sec)}
                >
                  {sec}s
                </StyledLengthPill>
              ))}
            </StyledLengthBar>
            {durationSec < minModelDuration && (
              <StyledHelperText>
                Generates at {minModelDuration}s and auto-trims cleanly to exact{' '}
                {durationSec}s.
              </StyledHelperText>
            )}
          </div>

          {/* Compact Render Controls */}
          <StyledCompactSettings>
            <select
              value={selectedVideoModel?.key ?? ''}
              onChange={(e) => setVideoModelKey(e.target.value)}
              title="Video model"
            >
              {videoModels.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              title="Aspect ratio"
            >
              <option value="9:16">9:16</option>
              <option value="4:5">4:5</option>
              <option value="1:1">1:1</option>
              <option value="16:9">16:9</option>
            </select>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              title="Resolution"
            >
              {availableResolutions.map((res) => (
                <option key={res} value={res}>
                  {res}
                </option>
              ))}
            </select>
            <StyledGhostButton
              type="button"
              data-active={generateAudio}
              onClick={() => setGenerateAudio((v) => !v)}
              title="Toggle generated audio"
            >
              {generateAudio ? 'Audio On' : 'Muted'}
            </StyledGhostButton>
          </StyledCompactSettings>

          <StyledPrimaryCta
            type="button"
            disabled={queueingVideo || !companyId || !selectedVideoModel}
            onClick={() => void handleGenerateEndScreen()}
          >
            {queueingVideo
              ? 'Queueing End Screen…'
              : `Generate ${durationSec}s End Screen${estimatedCredits > 0 ? ` · ${formatCredits(estimatedCredits)}` : ''}`}
          </StyledPrimaryCta>
        </StyledSectionCard>
      </StyledBuilderColumn>

      {/* ===================== RIGHT COLUMN: GENERATED END SCREENS & 1-CLICK APPEND ===================== */}
      <StyledGalleryColumn>
        <StyledAppendBar>
          <label>
            Append to Video
            <select
              value={appendTargetVideoId}
              onChange={(e) => setAppendTargetVideoId(e.target.value)}
            >
              {generatedVideos.length === 0 ? (
                <option value="">No AI videos yet</option>
              ) : (
                generatedVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                    {v.mediaMeta?.durationSec
                      ? ` (${v.mediaMeta.durationSec.toFixed(1)}s)`
                      : ''}
                  </option>
                ))
              )}
            </select>
          </label>
          <StyledBadge data-tone="blue">
            {endScreenVideos.length} end screen
            {endScreenVideos.length === 1 ? '' : 's'}
          </StyledBadge>
        </StyledAppendBar>

        {activeEndScreenJobs.map((job) => (
          <StyledProgressCard key={job.id}>
            <StyledCardHeader>
              <strong style={{ fontSize: 12 }}>{job.title}</strong>
              <StyledBadge data-tone="blue">
                {job.status} · {job.progress}%
              </StyledBadge>
            </StyledCardHeader>
            <StyledProgressTrack>
              <StyledProgressFill
                style={{ width: `${Math.max(8, job.progress)}%` }}
              />
            </StyledProgressTrack>
          </StyledProgressCard>
        ))}

        {endScreenVideos.length === 0 ? (
          <StyledEmptyBox>
            <strong>No End Screen Videos Yet</strong>
            <span>
              Connect {companyName || 'your brand'}&apos;s logo, pick a style or
              sample video, type your promo &amp; CTA, and hit Generate.
            </span>
          </StyledEmptyBox>
        ) : (
          <StyledVideoGrid>
            {endScreenVideos.map((clip) => {
              const isConfirming = confirmDeleteId === clip.id;
              const showPrompt = expandedPromptAssetId === clip.id;
              return (
                <StyledOutputCard key={clip.id}>
                  <StyledOutputMedia>
                    <video
                      src={studioMediaUrl(clip.mediaPath)}
                      poster={
                        clip.thumbnailPath
                          ? studioMediaUrl(clip.thumbnailPath)
                          : undefined
                      }
                      controls
                      playsInline
                      preload={clip.thumbnailPath ? 'none' : 'metadata'}
                    />
                    {clip.mediaMeta?.durationSec ? (
                      <StyledDurationTag>
                        {clip.mediaMeta.durationSec.toFixed(1)}s
                      </StyledDurationTag>
                    ) : null}
                  </StyledOutputMedia>
                  <StyledOutputBody>
                    <StyledOutputTitle>
                      <strong title={clip.title}>{clip.title}</strong>
                      {clip.approved && (
                        <StyledBadge data-tone="green">Approved</StyledBadge>
                      )}
                    </StyledOutputTitle>

                    <StyledPrimaryCta
                      type="button"
                      style={{ padding: '8px 12px', fontSize: 12 }}
                      disabled={
                        stitchingVideo ||
                        appendingAssetId === clip.id ||
                        !appendTargetVideoId
                      }
                      onClick={() => void handleAppendToVideo(clip, false)}
                    >
                      {appendingAssetId === clip.id
                        ? 'Stitching…'
                        : 'Append to Video'}
                    </StyledPrimaryCta>

                    <StyledActionRow>
                      <StyledGhostButton
                        type="button"
                        data-active={clip.approved}
                        onClick={() =>
                          void setAssetApprovedMutation({
                            variables: {
                              assetId: clip.id,
                              approved: !clip.approved,
                            },
                          }).then(() => onRefetch())
                        }
                      >
                        {clip.approved ? '✓ Approved' : 'Approve'}
                      </StyledGhostButton>
                      <StyledGhostButton
                        type="button"
                        onClick={() =>
                          setExpandedPromptAssetId(showPrompt ? null : clip.id)
                        }
                      >
                        {showPrompt ? 'Hide Prompt' : 'Prompt'}
                      </StyledGhostButton>
                      {isConfirming ? (
                        <>
                          <StyledGhostButton
                            type="button"
                            data-danger="true"
                            onClick={() =>
                              void archiveAssetMutation({
                                variables: { assetId: clip.id },
                              }).then(() => {
                                setConfirmDeleteId(null);
                                return onRefetch();
                              })
                            }
                          >
                            Confirm
                          </StyledGhostButton>
                          <StyledGhostButton
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </StyledGhostButton>
                        </>
                      ) : (
                        <StyledGhostButton
                          type="button"
                          onClick={() => setConfirmDeleteId(clip.id)}
                        >
                          Delete
                        </StyledGhostButton>
                      )}
                    </StyledActionRow>

                    {showPrompt && clip.promptUsed && (
                      <StyledHelperText
                        style={{
                          background: themeCssVariables.background.primary,
                          borderRadius: 7,
                          maxHeight: 120,
                          overflowY: 'auto',
                          padding: 7,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {clip.promptUsed}
                      </StyledHelperText>
                    )}
                  </StyledOutputBody>
                </StyledOutputCard>
              );
            })}
          </StyledVideoGrid>
        )}

        {/* Legacy still end-screen cards (only shown if any already exist) */}
        {endScreenImages.length > 0 && (
          <StyledLegacyDetails>
            <summary>
              Previous Static End Screen Images ({endScreenImages.length})
            </summary>
            <StyledVideoGrid style={{ marginTop: 12 }}>
              {endScreenImages.map((img) => (
                <StyledOutputCard key={img.id}>
                  <StyledOutputMedia>
                    <img src={studioMediaUrl(img.mediaPath)} alt={img.title} />
                  </StyledOutputMedia>
                  <StyledOutputBody>
                    <StyledOutputTitle>
                      <strong title={img.title}>{img.title}</strong>
                    </StyledOutputTitle>
                    <StyledActionRow>
                      <StyledGhostButton
                        type="button"
                        disabled={
                          stitchingVideo ||
                          appendingAssetId === img.id ||
                          !appendTargetVideoId
                        }
                        onClick={() => void handleAppendToVideo(img, true)}
                      >
                        {appendingAssetId === img.id
                          ? 'Stitching…'
                          : `Append (${Math.min(6, durationSec)}s)`}
                      </StyledGhostButton>
                      <StyledGhostButton
                        type="button"
                        onClick={() =>
                          void archiveAssetMutation({
                            variables: { assetId: img.id },
                          }).then(() => onRefetch())
                        }
                      >
                        Delete
                      </StyledGhostButton>
                    </StyledActionRow>
                  </StyledOutputBody>
                </StyledOutputCard>
              ))}
            </StyledVideoGrid>
          </StyledLegacyDetails>
        )}
      </StyledGalleryColumn>
    </StyledLayout>
  );
};
