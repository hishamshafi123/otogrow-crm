import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useStore } from 'jotai';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { DeliveryOperationalPage } from '@/delivery/operations-pages/DeliveryOperationalPage';
import {
  ANALYZE_DELIVERY_STUDIO_VIDEO_PROMPT,
  ARCHIVE_DELIVERY_STUDIO_ASSET,
  ARCHIVE_DELIVERY_STUDIO_PRODUCT_KIT,
  ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  BATCH_GENERATE_DELIVERY_STUDIO_VIDEOS,
  GENERATE_DELIVERY_STUDIO_CHARACTER_SHEET,
  GENERATE_DELIVERY_STUDIO_VIDEO,
  GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS,
  GET_DELIVERY_STUDIO_WORKSPACE,
  IMPORT_DELIVERY_STUDIO_PRODUCT_FROM_URL,
  IMPORT_DELIVERY_STUDIO_PRODUCTS_FROM_URLS,
  REFINE_DELIVERY_STUDIO_VIDEO_PROMPT,
  REMOVE_DELIVERY_STUDIO_PRODUCT_KIT_ASSET,
  RETRY_DELIVERY_STUDIO_JOB,
  SAVE_DELIVERY_STUDIO_PROVIDER_CONFIG,
  SET_DELIVERY_STUDIO_ASSET_APPROVED,
  UPDATE_DELIVERY_STUDIO_PRODUCT_ASSETS,
  UPSERT_DELIVERY_STUDIO_PRODUCT_KIT,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  estimateModelCredits,
  formatCredits,
  type StudioApiInputImageRefDTO,
  type StudioApiInputVideoRefDTO,
  type StudioApiRequestSnapshotDTO,
  type StudioAssetDTO,
  type StudioDriveFoldersResponseDTO,
  type StudioProductKitDTO,
  type StudioProviderId,
  type StudioReferenceVideoDTO,
  type StudioStageKey,
  type StudioWorkspacePayload,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';
import { DeliveryStudioApiInputInspector } from '@/delivery/studio/DeliveryStudioApiInputInspector';
import { DeliveryStudioCreditsAdminModal } from '@/delivery/studio/DeliveryStudioCreditsAdminModal';
import { DeliveryStudioEndScreensStage } from '@/delivery/studio/DeliveryStudioEndScreensStage';
import { DeliveryStudioHooksStage } from '@/delivery/studio/DeliveryStudioHooksStage';
import {
  DeliveryStudioLibraryModal,
  type StudioLibraryMode,
} from '@/delivery/studio/DeliveryStudioLibraryModal';
import { DeliveryStudioPresetModal } from '@/delivery/studio/DeliveryStudioPresetModal';
import { DeliveryStudioProviderModal } from '@/delivery/studio/DeliveryStudioProviderModal';
import { DeliveryStudioQueueDock } from '@/delivery/studio/DeliveryStudioQueueDock';
import { DeliveryStudioSettingsDrawer } from '@/delivery/studio/DeliveryStudioSettingsDrawer';
import { DeliveryStudioVideoEditorModal } from '@/delivery/studio/DeliveryStudioVideoEditorModal';
import { DeliveryStudioVideoPromptPanel } from '@/delivery/studio/DeliveryStudioVideoPromptPanel';
import { DeliveryStudioVideoTrimmerModal } from '@/delivery/studio/DeliveryStudioVideoTrimmerModal';
import {
  closeStudioTab,
  createEmptyStudioTab,
  focusOrCreateClientTab,
  formatStudioTabLabel,
  loadStudioTabsState,
  saveStudioTabsState,
  type StudioTabDraft,
  type StudioTabsState,
} from '@/delivery/studio/studio-tabs-storage';
import {
  buildStudioCastOutfitKey,
  findUnwornProductKitIds,
  resolveStudioCastOutfits,
  toggleStudioCastOutfit,
  toStudioCastOutfitAssignments,
} from '@/delivery/studio/studio-cast-outfits';
import { uploadStudioMultipart } from '@/delivery/studio/studio-upload';

// Avoid overflow: clip on a rounded outer shell wrapping <video> / sticky layers;
// Chromium on macOS can fail its synthesized clip mask and blank the whole interior.
const StyledShell = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 148px);
`;

const StyledTopBar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 13px 13px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: space-between;
  padding: 8px 14px;
`;

const StyledTabsRow = styled.div`
  align-items: center;
  display: flex;
  flex: 1;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
`;

const StyledTabPill = styled.div`
  align-items: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  font-weight: 500;
  gap: 6px;
  max-width: 210px;
  padding: 5px 10px;
  white-space: nowrap;

  &[data-active='true'] {
    background: ${themeCssVariables.background.primary};
    border-color: ${themeCssVariables.border.color.medium};
    color: ${themeCssVariables.font.color.primary};
    font-weight: 600;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const StyledTabClose = styled.button`
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.tertiary};
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 0 2px;

  &:hover {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledIconButton = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  font-weight: 500;
  gap: 5px;
  height: 30px;
  justify-content: center;
  padding: 0 10px;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &[data-pulse='true'] {
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledTopRight = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;
`;

const StyledClientSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  font-size: 12px;
  font-weight: 500;
  height: 30px;
  max-width: 220px;
  padding: 0 10px;
`;

const StyledClothingBadge = styled.span`
  background: ${themeCssVariables.color.transparent.blue2};
  border: 1px solid ${themeCssVariables.color.blue5};
  border-radius: 999px;
  color: ${themeCssVariables.color.blue};
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
  white-space: nowrap;
`;

const StyledDriveBadgeLink = styled(Link)`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  display: inline-flex;
  font-size: 11px;
  font-weight: 500;
  gap: 5px;
  height: 28px;
  max-width: 240px;
  overflow: hidden;
  padding: 0 10px;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.primary};
  }

  &[data-mapped='true'] {
    background: ${themeCssVariables.color.transparent.green2};
    border-color: ${themeCssVariables.color.green5};
    color: ${themeCssVariables.color.green};
  }

  &[data-mapped='false'] {
    background: ${themeCssVariables.color.transparent.orange2};
    border-color: ${themeCssVariables.color.orange5};
    color: ${themeCssVariables.color.orange};
  }
`;

const StyledStepperBar = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  gap: 6px;
  justify-content: center;
  padding: 10px 16px;
`;

const StyledStepButton = styled.button`
  align-items: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: 13px;
  font-weight: 500;
  gap: 7px;
  padding: 6px 14px;
  transition: background 120ms ease, color 120ms ease;

  &:hover {
    color: ${themeCssVariables.font.color.primary};
  }

  &[data-active='true'] {
    background: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.inverted};
    font-weight: 600;
  }
`;

const StyledStepNum = styled.span`
  font-size: 11px;
  opacity: 0.75;
`;

const StyledCanvas = styled.div`
  flex: 1;
  margin: 0 auto;
  max-width: 1240px;
  padding: 22px 24px 32px;
  width: 100%;
`;

const StyledTwoCol = styled.div`
  align-items: start;
  display: grid;
  gap: 24px;
  grid-template-columns: minmax(340px, 430px) minmax(0, 1fr);

  @media (max-width: 980px) {
    grid-template-columns: 1fr;
  }
`;

const StyledBuilderStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const StyledSlotCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
`;

const StyledSlotHeader = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: space-between;

  h4 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13px;
    font-weight: 600;
    margin: 0;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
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
    padding: 8px 10px;
  }

  button {
    background: ${themeCssVariables.font.color.primary};
    border: none;
    border-radius: 8px;
    color: ${themeCssVariables.font.color.inverted};
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    padding: 0 13px;
    white-space: nowrap;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }
  }
`;

const StyledClothControls = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: space-between;

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 7px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    min-width: 0;
    padding: 6px 8px;
  }
`;

const StyledSubtleBtn = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 10px;
  white-space: nowrap;

  &:hover:not(:disabled) {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledSubtleUploadLabel = styled.label`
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
  padding: 4px 9px;
  white-space: nowrap;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  input {
    display: none;
  }
`;

const StyledNumberedGrid = styled.div`
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
`;

const StyledClothThumb = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 9px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;

  &[data-included='true'] {
    border-color: ${themeCssVariables.color.blue};
  }

  &[data-included='false'] {
    opacity: 0.45;
  }

  img {
    aspect-ratio: 1 / 1;
    cursor: pointer;
    display: block;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledImageNumBadge = styled.span`
  background: ${themeCssVariables.background.transparent.strong};
  border-radius: 5px;
  color: ${themeCssVariables.font.color.inverted};
  font-size: 10px;
  font-weight: 600;
  left: 5px;
  padding: 2px 6px;
  position: absolute;
  top: 5px;
`;

const StyledThumbActions = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  justify-content: space-between;
  padding: 3px 4px;

  button {
    background: transparent;
    border: none;
    color: ${themeCssVariables.font.color.secondary};
    cursor: pointer;
    font-size: 11px;
    padding: 1px 4px;

    &:hover:not(:disabled) {
      color: ${themeCssVariables.font.color.primary};
    }

    &:disabled {
      opacity: 0.3;
    }
  }
`;

const StyledUploadLabel = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 10px;
  white-space: nowrap;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &[data-disabled='true'] {
    cursor: not-allowed;
    opacity: 0.5;
  }

  input {
    display: none;
  }
`;

const StyledPickerTrigger = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  color: inherit;
  cursor: pointer;
  display: flex;
  gap: 12px;
  padding: 10px;
  text-align: left;
  transition: border-color 120ms ease;
  width: 100%;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledPickerThumb = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  height: 46px;
  justify-content: center;
  overflow: hidden;
  width: 46px;

  img,
  video {
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledPickerMeta = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    color: ${themeCssVariables.font.color.secondary};
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const StyledChangeLabel = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 11px;
  font-weight: 500;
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
  padding: 12px 18px;
  width: 100%;

  &:hover:not(:disabled) {
    opacity: 0.92;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`;

const StyledGalleryColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const StyledGalleryHeader = styled.div`
  align-items: center;
  display: flex;
  justify-content: space-between;

  h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 14px;
    font-weight: 600;
    margin: 0;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 12px;
  }
`;

const StyledAssetGrid = styled.div`
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
`;

const StyledAssetCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  &[data-selected='true'] {
    border-color: ${themeCssVariables.color.blue};
  }
`;

const StyledAssetMedia = styled.div`
  aspect-ratio: 3 / 4;
  background: ${themeCssVariables.background.tertiary};
  overflow: hidden;
  position: relative;
  width: 100%;

  &[data-video='true'] {
    aspect-ratio: 9 / 16;
  }

  img,
  video {
    display: block;
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledAssetFooter = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const StyledMetaChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
`;

const StyledMiniChip = styled.span`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 10px;
  padding: 2px 7px;
`;

const StyledLockedEnvPill = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  font-size: 12px;
  gap: 8px;
  justify-content: space-between;
  padding: 8px 10px;

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
  }
`;

const StyledProgressCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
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

const StyledEmptyState = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 13px;
  padding: 44px 20px;
  text-align: center;
`;

const StyledMessage = styled.div`
  border-radius: 8px;
  font-size: 12px;
  padding: 9px 12px;

  &[data-tone='error'] {
    background: ${themeCssVariables.color.transparent.red2};
    color: ${themeCssVariables.color.red};
  }

  &[data-tone='info'] {
    background: ${themeCssVariables.color.transparent.blue2};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledBatchRowCard = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 9px;
  display: grid;
  gap: 8px;
  grid-template-columns: 1.2fr 1fr 1fr auto;
  padding: 10px;

  select,
  input {
    background: ${themeCssVariables.background.secondary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 6px;
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    padding: 6px 8px;
  }
`;

const StyledClientPicker = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin: 12px auto 0;
  max-width: 780px;
  width: 100%;
`;

const StyledClientPickerHeader = styled.div`
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  justify-content: space-between;

  h2 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 18px;
    font-weight: 600;
    margin: 0;
  }

  p {
    color: ${themeCssVariables.font.color.secondary};
    font-size: 13px;
    margin: 4px 0 0;
  }

  a {
    color: ${themeCssVariables.color.blue};
    font-size: 12px;
    font-weight: 500;
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }
`;

const StyledClientPickerSearch = styled.input`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  color: ${themeCssVariables.font.color.primary};
  font-size: 13px;
  padding: 9px 12px;
  width: 100%;
`;

const StyledClientPickerGrid = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
`;

const StyledClientPickerCard = styled.button`
  align-items: flex-start;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  text-align: left;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    transform 140ms ease;

  &:hover {
    background: ${themeCssVariables.background.primary};
    border-color: ${themeCssVariables.color.blue};
    transform: translateY(-1px);
  }
`;

const StyledClientPickerCardTop = styled.div`
  align-items: center;
  display: flex;
  gap: 10px;
  width: 100%;
`;

const StyledClientPickerAvatar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 9px;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  height: 34px;
  justify-content: center;
  width: 34px;
`;

const StyledClientPickerName = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
  }
`;

const StyledClientPickerTags = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
`;

const StyledClientPickerTag = styled.span`
  background: ${themeCssVariables.background.tertiary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 10px;
  font-weight: 500;
  padding: 2px 8px;

  &[data-clothing='true'] {
    background: ${themeCssVariables.color.transparent.blue2};
    border-color: ${themeCssVariables.color.blue5};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledTogglePill = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 6px;
  padding: 4px 10px;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;

  &[data-on='true'] {
    background: ${themeCssVariables.color.transparent.blue2};
    border-color: ${themeCssVariables.color.blue5};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledToggleDot = styled.span`
  background: ${themeCssVariables.font.color.tertiary};
  border-radius: 999px;
  display: inline-block;
  height: 7px;
  width: 7px;

  &[data-on='true'] {
    background: ${themeCssVariables.color.blue};
  }
`;

const StyledPromptHint = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: 11px;
  line-height: 1.4;
`;

const StyledCostCaption = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 11px;
  text-align: center;
`;

const StyledDismissBtn = styled.button`
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.tertiary};
  cursor: pointer;
  font-size: 12px;
  padding: 0 4px;

  &:hover {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledMultiModeBar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: space-between;
  padding: 8px 10px;
`;

const StyledMultiModeLabel = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
`;

const StyledMultiModeGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
`;

const StyledMultiModePill = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 5px;
  padding: 4px 9px;
  transition: all 0.12s ease;

  &[data-on='true'] {
    background: ${themeCssVariables.color.blue10};
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledMultiChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledMultiChip = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 6px;
  padding: 4px 8px;

  &[data-active='true'] {
    background: ${themeCssVariables.color.blue10};
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }

  button {
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    opacity: 0.7;
    padding: 0;
  }

  button:hover {
    opacity: 1;
  }
`;

const StyledCastList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const StyledCastRow = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  display: grid;
  gap: 8px;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  padding: 6px 8px;
`;

const StyledCastAvatar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  border-radius: 6px;
  display: flex;
  font-size: 10px;
  font-weight: 600;
  height: 28px;
  justify-content: center;
  overflow: hidden;
  width: 28px;

  img {
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledCastMeta = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const StyledCastWearsRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  > span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
  }
`;

const StyledCastGarmentChip = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  max-width: 180px;
  overflow: hidden;
  padding: 2px 6px;
  text-overflow: ellipsis;
  white-space: nowrap;

  &[aria-pressed='true'] {
    background: ${themeCssVariables.color.blue10};
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledCastRemoveButton = styled.button`
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.tertiary};
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 2px 4px;

  &:hover {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledCastWarning = styled.div`
  color: ${themeCssVariables.color.orange};
  font-size: 11px;
  line-height: 1.4;
`;

const StyledMultiUrlBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;

  textarea {
    background: ${themeCssVariables.background.secondary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    font-family: inherit;
    font-size: 12px;
    min-height: 68px;
    padding: 8px 10px;
    resize: vertical;
  }
`;

const isClothingTagLabel = (tag: string): boolean => {
  const normalized = tag.trim().toLowerCase();
  return (
    normalized === 'clothing brand' ||
    normalized === 'clothing' ||
    normalized === 'apparel'
  );
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

export const DeliveryAiStudioPage = () => (
  <DeliveryOperationalPage view="studio">
    <DeliveryAiStudioWorkspace />
  </DeliveryOperationalPage>
);

const DeliveryAiStudioWorkspace = () => {
  const store = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tabsState, setTabsState] = useState<StudioTabsState>(() =>
    loadStudioTabsState(),
  );
  const [pickerTabIds, setPickerTabIds] = useState<Set<string>>(() => new Set());
  const [clientPickerSearch, setClientPickerSearch] = useState('');

  // Overlays & modals
  const [libraryModal, setLibraryModal] = useState<StudioLibraryMode | null>(
    null,
  );
  const [pendingRefTrimFile, setPendingRefTrimFile] = useState<File | null>(
    null,
  );
  const [editingVideoAsset, setEditingVideoAsset] =
    useState<StudioAssetDTO | null>(null);
  const [editingRefVideo, setEditingRefVideo] =
    useState<StudioReferenceVideoDTO | null>(null);
  const [confirmDeleteRefVideoId, setConfirmDeleteRefVideoId] = useState<
    string | null
  >(null);
  const [deletingRefVideoId, setDeletingRefVideoId] = useState<string | null>(
    null,
  );
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<
    string | null
  >(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsAdminOpen, setCreditsAdminOpen] = useState(false);
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  // Product URL import & manual upload state
  const [productUrlInput, setProductUrlInput] = useState('');
  const [multiUrlInput, setMultiUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Reference video duration detection, Gemini prompt analysis & dismissed failure cards
  const [detectedRefDurations, setDetectedRefDurations] = useState<
    Record<string, number>
  >({});
  const [analyzingPrompt, setAnalyzingPrompt] = useState(false);
  const [refiningPrompt, setRefiningPrompt] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [autoAttemptedKeys, setAutoAttemptedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const markAutoAttemptedKey = useCallback((key: string) => {
    setAutoAttemptedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);
  const clearAutoAttemptedKey = useCallback((key: string) => {
    setAutoAttemptedKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);
  const [dismissedFailedJobIds, setDismissedFailedJobIds] = useState<
    Set<string>
  >(() => new Set());

  const [busyGenerate, setBusyGenerate] = useState(false);
  const [banner, setBanner] = useState<{
    tone: 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    saveStudioTabsState(tabsState);
  }, [tabsState]);

  const activeTab = useMemo(
    () =>
      tabsState.tabs.find((t) => t.id === tabsState.activeTabId) ??
      tabsState.tabs[0],
    [tabsState],
  );

  const patchActiveTab = useCallback((patch: Partial<StudioTabDraft>) => {
    setTabsState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) =>
        t.id === prev.activeTabId ? { ...t, ...patch } : t,
      ),
    }));
  }, []);

  // Deep-link support (?companyId=...&projectId=...)
  useEffect(() => {
    const deepCompany = searchParams.get('companyId');
    const deepProject = searchParams.get('projectId');
    const deepStage = searchParams.get('stage') as StudioStageKey | null;
    if (!deepCompany) return;
    setTabsState((prev) =>
      focusOrCreateClientTab(prev, {
        companyId: deepCompany,
        projectId: deepProject,
        stage: deepStage ?? undefined,
      }),
    );
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('companyId');
    nextParams.delete('projectId');
    nextParams.delete('stage');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const workspaceQuery = useQuery<{
    deliveryStudioWorkspace: StudioWorkspacePayload;
  }>(GET_DELIVERY_STUDIO_WORKSPACE, {
    variables: {
      companyId: activeTab.companyId,
      projectId: activeTab.projectId,
    },
    fetchPolicy: 'cache-and-network',
  });

  const workspace = workspaceQuery.data?.deliveryStudioWorkspace;

  const clientDriveQuery = useQuery<{
    deliveryStudioClientDriveFolders: StudioDriveFoldersResponseDTO;
  }>(GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS, {
    variables: {
      companyId: activeTab.companyId ?? '',
    },
    skip: !activeTab.companyId,
    fetchPolicy: 'cache-and-network',
  });

  const clientDrive = clientDriveQuery.data?.deliveryStudioClientDriveFolders;

  // Keep active tab synced with Delivery Clients roster without overriding new client-picker tabs
  useEffect(() => {
    if (!workspace) return;
    if (workspace.clients.length === 0) return;

    if (!activeTab.companyId) {
      // Only auto-pick the first client on initial cold boot (single tab not opened via "+")
      if (tabsState.tabs.length === 1 && !pickerTabIds.has(activeTab.id)) {
        const first = workspace.clients[0];
        patchActiveTab({
          companyId: first.id,
          projectId: null,
          label: first.name,
        });
      }
      return;
    }

    const validClient = workspace.clients.find(
      (c) => c.id === activeTab.companyId,
    );
    if (!validClient) {
      // Saved tab pointed to a client removed from Clients section -> let user pick cleanly
      setPickerTabIds((prev) => {
        if (prev.has(activeTab.id)) return prev;
        const next = new Set(prev);
        next.add(activeTab.id);
        return next;
      });
      patchActiveTab({
        companyId: null,
        projectId: null,
        label: 'New Tab',
      });
    } else if (
      activeTab.label === 'New Studio Tab' ||
      activeTab.label === 'Client Studio' ||
      activeTab.label === 'New Tab'
    ) {
      patchActiveTab({
        label: formatStudioTabLabel(
          workspace.clients,
          activeTab.companyId,
          activeTab.projectId,
        ),
      });
    }
  }, [
    workspace,
    activeTab.id,
    activeTab.companyId,
    activeTab.projectId,
    activeTab.label,
    tabsState.tabs.length,
    pickerTabIds,
    patchActiveTab,
  ]);

  // Poll automatically when any job is active
  const activeJobs = useMemo(
    () =>
      (workspace?.jobs ?? []).filter((j) =>
        ['QUEUED', 'STAGING', 'PROCESSING', 'DOWNLOADING'].includes(j.status),
      ),
    [workspace?.jobs],
  );
  useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = window.setInterval(() => {
      void workspaceQuery.refetch();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeJobs.length, workspaceQuery]);

  // Mutations
  const [importFromUrlMutation] = useMutation<{
    importDeliveryStudioProductFromUrl: {
      productKit: StudioProductKitDTO;
      importedCount: number;
    };
  }>(IMPORT_DELIVERY_STUDIO_PRODUCT_FROM_URL);

  const [importFromUrlsMutation] = useMutation<{
    importDeliveryStudioProductsFromUrls: {
      totalUrls: number;
      successCount: number;
      imported: Array<{
        productKit: StudioProductKitDTO;
        importedCount: number;
        sourceUrl: string;
      }>;
      errors: Array<{ url: string; message: string }>;
    };
  }>(IMPORT_DELIVERY_STUDIO_PRODUCTS_FROM_URLS);

  const [upsertProductMutation] = useMutation<{
    upsertDeliveryStudioProductKit: StudioProductKitDTO;
  }>(UPSERT_DELIVERY_STUDIO_PRODUCT_KIT);

  const [updateProductAssetsMutation] = useMutation(
    UPDATE_DELIVERY_STUDIO_PRODUCT_ASSETS,
  );
  const [removeProductAssetMutation] = useMutation(
    REMOVE_DELIVERY_STUDIO_PRODUCT_KIT_ASSET,
  );
  const [generateCharSheetMutation] = useMutation(
    GENERATE_DELIVERY_STUDIO_CHARACTER_SHEET,
  );
  const [generateVideoMutation] = useMutation(GENERATE_DELIVERY_STUDIO_VIDEO);
  const [batchVideosMutation] = useMutation(
    BATCH_GENERATE_DELIVERY_STUDIO_VIDEOS,
  );
  const [approveAssetMutation] = useMutation(
    SET_DELIVERY_STUDIO_ASSET_APPROVED,
  );
  const [archiveReferenceVideoMutation] = useMutation(
    ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  );
  const [archiveAssetMutation] = useMutation(ARCHIVE_DELIVERY_STUDIO_ASSET);
  const [archiveProductKitMutation] = useMutation(
    ARCHIVE_DELIVERY_STUDIO_PRODUCT_KIT,
  );
  const [retryJobMutation] = useMutation(RETRY_DELIVERY_STUDIO_JOB);
  const [renamingKitId, setRenamingKitId] = useState<string | null>(null);
  const [kitNameDraft, setKitNameDraft] = useState('');
  const [savingKitName, setSavingKitName] = useState(false);
  const [confirmDeleteKitId, setConfirmDeleteKitId] = useState<string | null>(
    null,
  );
  const [deletingKitId, setDeletingKitId] = useState<string | null>(null);
  const [confirmDeleteSheetId, setConfirmDeleteSheetId] = useState<
    string | null
  >(null);
  const [deletingSheetId, setDeletingSheetId] = useState<string | null>(null);
  const [lightboxSheet, setLightboxSheet] = useState<StudioAssetDTO | null>(
    null,
  );
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [analyzeVideoPromptMutation] = useMutation<{
    analyzeDeliveryStudioVideoPrompt: {
      prompt: string;
      source: string;
      modelId: string | null;
      summary: string;
      analyzedImageCount: number;
      newlyAnalyzedImageCount?: number;
      cachedImageCount?: number;
      videoAnalysisFromCache?: boolean;
      videoAnalysisSaved?: boolean;
      videoAnalysisText?: string | null;
      videoAnalyzedAt?: string | null;
      referenceVideoDurationSec: number | null;
    };
  }>(ANALYZE_DELIVERY_STUDIO_VIDEO_PROMPT);

  const [refineVideoPromptMutation] = useMutation<{
    refineDeliveryStudioVideoPrompt: {
      prompt: string;
      source: string;
      modelId: string | null;
      summary: string;
    };
  }>(REFINE_DELIVERY_STUDIO_VIDEO_PROMPT);

  const [saveProviderConfigMutation] = useMutation(
    SAVE_DELIVERY_STUDIO_PROVIDER_CONFIG,
  );
  const [savingPromptModel, setSavingPromptModel] = useState(false);
  const [localPromptModelOverride, setLocalPromptModelOverride] = useState<
    string | null
  >(null);
  const effectivePromptModelId =
    localPromptModelOverride ||
    workspace?.providerConfig?.geminiModelId ||
    null;

  // Derived data
  const clients = useMemo(
    () => workspace?.clients ?? [],
    [workspace?.clients],
  );
  const selectedClient = clients.find((c) => c.id === activeTab.companyId);
  const isClothingBrandClient = Boolean(
    activeTab.companyId &&
      (selectedClient?.isClothingBrand ??
        workspace?.selectedClientIsClothingBrand),
  );
  const effectiveLayout: 'CLOTHING' | 'GENERAL' =
    activeTab.layoutModeOverride === 'AUTO'
      ? isClothingBrandClient
        ? 'CLOTHING'
        : 'GENERAL'
      : activeTab.layoutModeOverride;

  const openClientIds = useMemo(
    () =>
      new Set(
        tabsState.tabs
          .filter((tab) => tab.id !== activeTab.id && Boolean(tab.companyId))
          .map((tab) => tab.companyId as string),
      ),
    [tabsState.tabs, activeTab.id],
  );

  const filteredPickerClients = useMemo(() => {
    const q = clientPickerSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.tags ?? []).some((tag) => tag.toLowerCase().includes(q)),
    );
  }, [clients, clientPickerSearch]);

  const presets = useMemo(() => workspace?.presets ?? [], [workspace?.presets]);
  const avatarPresets = useMemo(
    () => presets.filter((p) => p.kind === 'CASTING_PERSONA'),
    [presets],
  );
  const environmentPresets = useMemo(
    () => presets.filter((p) => p.kind === 'ENVIRONMENT'),
    [presets],
  );
  const characterPresets = useMemo(
    () => presets.filter((p) => p.kind === 'CHARACTER_SHEET'),
    [presets],
  );
  const videoPresets = useMemo(
    () => presets.filter((p) => p.kind === 'VIDEO_GENERATION'),
    [presets],
  );
  const hookPresets = useMemo(
    () => presets.filter((p) => p.kind === 'TEXT_HOOK'),
    [presets],
  );

  const imageModels = useMemo(
    () => (workspace?.catalog ?? []).filter((m) => m.kind === 'IMAGE'),
    [workspace?.catalog],
  );
  const videoModels = useMemo(
    () => (workspace?.catalog ?? []).filter((m) => m.kind === 'VIDEO'),
    [workspace?.catalog],
  );

  const currentImageModel = useMemo(
    () => imageModels.find((m) => m.key === activeTab.imageModelKey),
    [imageModels, activeTab.imageModelKey],
  );
  const currentVideoModel = useMemo(
    () => videoModels.find((m) => m.key === activeTab.videoModelKey),
    [videoModels, activeTab.videoModelKey],
  );
  const compareVideoModel = useMemo(
    () =>
      activeTab.compareMode &&
      activeTab.compareModelKey !== activeTab.videoModelKey
        ? videoModels.find((m) => m.key === activeTab.compareModelKey)
        : undefined,
    [
      videoModels,
      activeTab.compareMode,
      activeTab.compareModelKey,
      activeTab.videoModelKey,
    ],
  );

  const garments = useMemo(
    () => workspace?.productKits ?? [],
    [workspace?.productKits],
  );
  const selectedGarment = useMemo(
    () =>
      garments.find((g) => g.id === activeTab.selectedProductKitId) ??
      garments[0] ??
      null,
    [garments, activeTab.selectedProductKitId],
  );

  // Keep included image IDs synced when switching garments
  const includedAssetIdSet = useMemo(() => {
    if (!selectedGarment) return new Set<string>();
    const validIds = selectedGarment.assets.map((a) => a.id);
    if (activeTab.selectedProductAssetIds.length === 0) {
      return new Set(validIds);
    }
    const intersection = activeTab.selectedProductAssetIds.filter((id) =>
      validIds.includes(id),
    );
    return new Set(intersection.length > 0 ? intersection : validIds);
  }, [selectedGarment, activeTab.selectedProductAssetIds]);

  const selectedAvatar = useMemo(
    () =>
      avatarPresets.find((p) => p.id === activeTab.selectedAvatarPresetId) ??
      null,
    [avatarPresets, activeTab.selectedAvatarPresetId],
  );

  const selectedEnvironment = useMemo(
    () =>
      environmentPresets.find(
        (p) => p.id === activeTab.selectedEnvironmentPresetId,
      ) ?? null,
    [environmentPresets, activeTab.selectedEnvironmentPresetId],
  );

  // Multi-Product / Multi-Character / Multi-Environment resolved lists
  const activeMultiProductKitIds = useMemo(() => {
    if (!activeTab.multiProductMode) {
      return selectedGarment ? [selectedGarment.id] : [];
    }
    const valid = new Set(garments.map((g) => g.id));
    const list = (activeTab.selectedProductKitIds ?? []).filter((id) =>
      valid.has(id),
    );
    if (list.length > 0) return list;
    return selectedGarment ? [selectedGarment.id] : [];
  }, [
    activeTab.multiProductMode,
    activeTab.selectedProductKitIds,
    garments,
    selectedGarment,
  ]);

  const activeMultiAvatarIds = useMemo(() => {
    if (!activeTab.multiCharacterMode) {
      return selectedAvatar ? [selectedAvatar.id] : [];
    }
    const valid = new Set(avatarPresets.map((p) => p.id));
    const list = (activeTab.selectedAvatarPresetIds ?? []).filter((id) =>
      valid.has(id),
    );
    if (list.length > 0) return list;
    return selectedAvatar ? [selectedAvatar.id] : [];
  }, [
    activeTab.multiCharacterMode,
    activeTab.selectedAvatarPresetIds,
    avatarPresets,
    selectedAvatar,
  ]);

  const activeMultiEnvironmentIds = useMemo(() => {
    if (!activeTab.multiEnvironmentMode) {
      return selectedEnvironment ? [selectedEnvironment.id] : [];
    }
    const valid = new Set(environmentPresets.map((p) => p.id));
    const list = (activeTab.selectedEnvironmentPresetIds ?? []).filter((id) =>
      valid.has(id),
    );
    if (list.length > 0) return list;
    return selectedEnvironment ? [selectedEnvironment.id] : [];
  }, [
    activeTab.multiEnvironmentMode,
    activeTab.selectedEnvironmentPresetIds,
    environmentPresets,
    selectedEnvironment,
  ]);

  const toggleMultiProductKit = (kitId: string) => {
    const current = activeMultiProductKitIds;
    const exists = current.includes(kitId);
    const next = exists
      ? current.filter((id) => id !== kitId)
      : [...current, kitId];
    patchActiveTab({
      selectedProductKitIds: next,
      selectedProductKitId: next[0] ?? null,
    });
  };

  const toggleMultiCharSheet = (sheetId: string) => {
    const current =
      activeTab.selectedCharacterAssetIds.length > 0
        ? activeTab.selectedCharacterAssetIds
        : activeTab.selectedCharacterAssetId
          ? [activeTab.selectedCharacterAssetId]
          : [];
    const exists = current.includes(sheetId);
    const next = exists
      ? current.filter((id) => id !== sheetId)
      : [...current, sheetId];
    patchActiveTab({
      selectedCharacterAssetIds: next,
      selectedCharacterAssetId: next[0] ?? null,
    });
  };

  const removeMultiAvatar = (presetId: string) => {
    const next = activeMultiAvatarIds.filter((id) => id !== presetId);
    patchActiveTab({
      selectedAvatarPresetIds: next,
      selectedAvatarPresetId: next[0] ?? null,
    });
  };

  const removeMultiEnvironment = (presetId: string) => {
    const next = activeMultiEnvironmentIds.filter((id) => id !== presetId);
    patchActiveTab({
      selectedEnvironmentPresetIds: next,
      selectedEnvironmentPresetId: next[0] ?? null,
    });
  };

  const endScreenSampleVideos = useMemo(
    () =>
      (workspace?.referenceVideos ?? []).filter((v) =>
        (v.tags ?? []).includes('end-screen-sample'),
      ),
    [workspace?.referenceVideos],
  );
  const referenceVideos = useMemo(
    () =>
      (workspace?.referenceVideos ?? []).filter(
        (v) => !(v.tags ?? []).includes('end-screen-sample'),
      ),
    [workspace?.referenceVideos],
  );
  const selectedRefVideo = useMemo(
    () =>
      referenceVideos.find((v) => v.id === activeTab.selectedReferenceVideoId) ??
      null,
    [referenceVideos, activeTab.selectedReferenceVideoId],
  );

  const effectiveRefDurationSec = useMemo(() => {
    const metaDur = selectedRefVideo?.mediaMeta?.durationSec;
    if (
      typeof metaDur === 'number' &&
      Number.isFinite(metaDur) &&
      metaDur > 0
    ) {
      return metaDur;
    }
    if (selectedRefVideo && detectedRefDurations[selectedRefVideo.id]) {
      return detectedRefDurations[selectedRefVideo.id];
    }
    return null;
  }, [selectedRefVideo, detectedRefDurations]);

  // Probe reference video duration client-side if server metadata didn't have it (e.g. older uploads before MP4 parser)
  useEffect(() => {
    if (!selectedRefVideo) return;
    const metaDur = selectedRefVideo.mediaMeta?.durationSec;
    if (
      typeof metaDur === 'number' &&
      Number.isFinite(metaDur) &&
      metaDur > 0
    ) {
      return;
    }
    if (detectedRefDurations[selectedRefVideo.id]) return;

    const url = studioMediaUrl(selectedRefVideo.streamPath);
    if (!url) return;

    let cancelled = false;
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const cleanup = () => {
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // ignore
      }
    };
    const onLoaded = () => {
      if (
        !cancelled &&
        Number.isFinite(video.duration) &&
        video.duration > 0
      ) {
        const dur = Number(video.duration.toFixed(2));
        setDetectedRefDurations((prev) =>
          prev[selectedRefVideo.id] === dur
            ? prev
            : { ...prev, [selectedRefVideo.id]: dur },
        );
      }
      cleanup();
    };
    const onError = () => cleanup();
    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.src = url;
    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
      cleanup();
    };
  }, [selectedRefVideo, detectedRefDurations]);

  // Auto-match output video duration to the selected reference video's real duration (clamped to model min/max)
  useEffect(() => {
    if (!activeTab.videoDurationAutoMatched) return;
    if (
      typeof effectiveRefDurationSec !== 'number' ||
      !Number.isFinite(effectiveRefDurationSec) ||
      effectiveRefDurationSec <= 0
    ) {
      return;
    }
    const minSec = currentVideoModel?.capabilities.minDurationSec ?? 4;
    const maxSec = currentVideoModel?.capabilities.maxDurationSec ?? 15;
    const matched = Math.max(
      minSec,
      Math.min(maxSec, Math.round(effectiveRefDurationSec)),
    );
    if (activeTab.videoDurationSec !== matched) {
      patchActiveTab({ videoDurationSec: matched });
    }
  }, [
    effectiveRefDurationSec,
    activeTab.videoDurationAutoMatched,
    activeTab.videoDurationSec,
    currentVideoModel?.capabilities.minDurationSec,
    currentVideoModel?.capabilities.maxDurationSec,
    patchActiveTab,
  ]);

  const characterSheets = useMemo(
    () => workspace?.characterSheets ?? [],
    [workspace?.characterSheets],
  );
  const selectedCharSheet = useMemo(
    () =>
      characterSheets.find((c) => c.id === activeTab.selectedCharacterAssetId) ??
      characterSheets[0] ??
      null,
    [characterSheets, activeTab.selectedCharacterAssetId],
  );

  const generatedVideos = useMemo(
    () => workspace?.generatedVideos ?? [],
    [workspace?.generatedVideos],
  );
  const selectedVideo = useMemo(
    () =>
      generatedVideos.find((v) => v.id === activeTab.selectedVideoAssetId) ??
      generatedVideos.find((v) => v.approved) ??
      generatedVideos[0] ??
      null,
    [generatedVideos, activeTab.selectedVideoAssetId],
  );

  // Environment inherited from the selected Character Sheet for Step 2
  const lockedEnvironmentName = useMemo(() => {
    const meta = selectedCharSheet?.metadata ?? {};
    if (typeof meta.environmentName === 'string' && meta.environmentName) {
      return meta.environmentName;
    }
    if (selectedEnvironment) return selectedEnvironment.name;
    return 'Matches Character Sheet';
  }, [selectedCharSheet, selectedEnvironment]);

  // Handlers
  const handleSelectClient = (companyId: string) => {
    if (!companyId) return;
    const client = clients.find((c) => c.id === companyId);
    setPickerTabIds((prev) => {
      if (!prev.has(activeTab.id)) return prev;
      const next = new Set(prev);
      next.delete(activeTab.id);
      return next;
    });
    setClientPickerSearch('');
    patchActiveTab({
      companyId,
      projectId: null,
      label: client?.name ?? 'Client Studio',
      selectedProductKitId: null,
      selectedProductAssetIds: [],
      selectedCharacterAssetId: null,
      selectedVideoAssetId: null,
    });
    setBanner(null);
  };

  const handleFetchProductUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab.companyId || !productUrlInput.trim()) return;
    setBanner(null);
    setImportingUrl(true);
    try {
      const res = await importFromUrlMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            projectId: activeTab.projectId,
            url: productUrlInput.trim(),
            maxImages: 8,
          },
        },
      });
      const imported = res.data?.importDeliveryStudioProductFromUrl;
      if (imported?.productKit) {
        patchActiveTab({
          selectedProductKitId: imported.productKit.id,
          selectedProductAssetIds: imported.productKit.assets.map((a) => a.id),
        });
        setProductUrlInput('');
        setBanner({
          tone: 'info',
          text: `Imported ${imported.importedCount} numbered product image${imported.importedCount === 1 ? '' : 's'} from link.`,
        });
        await workspaceQuery.refetch();
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not extract images from that link. Try uploading photos directly.',
      });
    } finally {
      setImportingUrl(false);
    }
  };

  const handleBatchFetchProductUrls = async () => {
    if (!activeTab.companyId || !multiUrlInput.trim()) return;
    const urls = multiUrlInput
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));
    if (urls.length === 0) {
      setBanner({
        tone: 'error',
        text: 'Paste one or more valid https:// product links (one per line).',
      });
      return;
    }
    setBanner(null);
    setImportingUrl(true);
    try {
      const res = await importFromUrlsMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            projectId: activeTab.projectId,
            urls: urls.slice(0, 10),
            maxImagesPerProduct: 6,
          },
        },
      });
      const result = res.data?.importDeliveryStudioProductsFromUrls;
      if (result) {
        const newKitIds = result.imported.map((item) => item.productKit.id);
        const mergedKitIds = Array.from(
          new Set([...activeMultiProductKitIds, ...newKitIds]),
        );
        if (newKitIds.length > 0) {
          patchActiveTab({
            multiProductMode: true,
            selectedProductKitId: mergedKitIds[0] ?? null,
            selectedProductKitIds: mergedKitIds,
          });
        }
        setMultiUrlInput('');
        const errNote =
          result.errors.length > 0
            ? ` (${result.errors.length} link${result.errors.length === 1 ? '' : 's'} skipped)`
            : '';
        setBanner({
          tone: result.successCount > 0 ? 'info' : 'error',
          text: `Extracted ${result.successCount} of ${result.totalUrls} product link${result.totalUrls === 1 ? '' : 's'}${errNote}.`,
        });
        await workspaceQuery.refetch();
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not extract products from links.',
      });
    } finally {
      setImportingUrl(false);
    }
  };

  const handleManualPhotoUpload = async (
    files: File[],
    opts?: { createNew?: boolean },
  ) => {
    if (!activeTab.companyId || files.length === 0) return;
    setBanner(null);
    setUploadingPhoto(true);
    try {
      let targetKitId: string | undefined = opts?.createNew
        ? undefined
        : selectedGarment?.id;
      let nextIndex = opts?.createNew ? 0 : (selectedGarment?.assets.length ?? 0);
      if (!targetKitId) {
        const created = await upsertProductMutation({
          variables: {
            input: {
              companyId: activeTab.companyId,
              projectId: activeTab.projectId,
              name: files[0].name.replace(/\.[^.]+$/, '') || 'Garment',
            },
          },
        });
        targetKitId = created.data?.upsertDeliveryStudioProductKit?.id;
      }
      if (!targetKitId) throw new Error('Could not prepare garment folder.');
      let latestUpdated: StudioProductKitDTO | null = null;
      for (const file of files) {
        nextIndex += 1;
        const formData = new FormData();
        formData.append('file', file);
        formData.append('role', nextIndex === 1 ? 'FRONT' : 'DETAIL');
        formData.append('label', `Image ${nextIndex}`);
        latestUpdated = await uploadStudioMultipart<StudioProductKitDTO>({
          store,
          endpointPath: `/portal/delivery-studio/product-kits/${targetKitId}/assets/upload`,
          formData,
        });
      }
      if (latestUpdated?.id) {
        patchActiveTab({
          selectedProductKitId: latestUpdated.id,
          selectedProductAssetIds: latestUpdated.assets.map((a) => a.id),
        });
      }
      await workspaceQuery.refetch();
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Photo upload failed.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleMoveGarmentAsset = async (index: number, delta: -1 | 1) => {
    if (!selectedGarment) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= selectedGarment.assets.length) return;
    const nextList = [...selectedGarment.assets];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(nextIdx, 0, moved);
    await updateProductAssetsMutation({
      variables: {
        input: {
          productKitId: selectedGarment.id,
          assets: nextList.map((a, idx) => ({
            id: a.id,
            label: `Image ${idx + 1}`,
          })),
        },
      },
    });
    await workspaceQuery.refetch();
  };

  const handleRemoveGarmentAsset = async (assetId: string) => {
    if (!selectedGarment) return;
    await removeProductAssetMutation({
      variables: { productKitId: selectedGarment.id, assetId },
    });
    patchActiveTab({
      selectedProductAssetIds: activeTab.selectedProductAssetIds.filter(
        (id) => id !== assetId,
      ),
    });
    await workspaceQuery.refetch();
  };

  const handleToggleGarmentAsset = (assetId: string) => {
    if (!selectedGarment) return;
    const current = Array.from(includedAssetIdSet);
    const exists = current.includes(assetId);
    const next = exists
      ? current.filter((id) => id !== assetId)
      : [...current, assetId];
    if (next.length === 0) return; // keep at least 1 image selected
    patchActiveTab({ selectedProductAssetIds: next });
  };

  const handleGenerateCharacterSheet = async () => {
    if (!activeTab.companyId) return;
    setBanner(null);
    setBusyGenerate(true);
    try {
      const selectedIds = Array.from(includedAssetIdSet);
      await generateCharSheetMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            projectId: activeTab.projectId,
            productKitId: selectedGarment?.id ?? null,
            ...(activeTab.multiProductMode && activeMultiProductKitIds.length > 0
              ? { productKitIds: activeMultiProductKitIds }
              : {}),
            productAssetIds:
              !activeTab.multiProductMode && selectedIds.length > 0
                ? selectedIds
                : undefined,
            presetId: activeTab.characterPresetId ?? undefined,
            castingPresetId: selectedAvatar?.id ?? undefined,
            ...(activeTab.multiCharacterMode && activeMultiAvatarIds.length > 0
              ? { castingPresetIds: activeMultiAvatarIds }
              : {}),
            environmentPresetId: selectedEnvironment?.id ?? undefined,
            ...(activeTab.multiEnvironmentMode &&
            activeMultiEnvironmentIds.length > 0
              ? { environmentPresetIds: activeMultiEnvironmentIds }
              : {}),
            modelKey: activeTab.imageModelKey,
            routingMode: activeTab.routingMode,
            angles: activeTab.characterAngles,
            angleLayout: activeTab.characterAngleLayout,
            aspectRatio: activeTab.imageAspectRatio,
            resolution: activeTab.imageResolution,
            candidateCount: activeTab.imageCandidateCount,
            customNotes: activeTab.characterCustomNotes || undefined,
          },
        },
      });
      setBanner({
        tone: 'info',
        text: 'Generating Character Sheet… it will appear on the right as soon as ready.',
      });
      await workspaceQuery.refetch();
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not start Character Sheet generation.',
      });
    } finally {
      setBusyGenerate(false);
    }
  };

  const handleUseCharacterSheetForVideo = (sheet: StudioAssetDTO) => {
    const meta = sheet.metadata ?? {};
    const envPresetId =
      typeof meta.environmentPresetId === 'string'
        ? meta.environmentPresetId
        : activeTab.selectedEnvironmentPresetId;
    patchActiveTab({
      selectedCharacterAssetId: sheet.id,
      selectedProductKitId: sheet.productKitId ?? activeTab.selectedProductKitId,
      selectedEnvironmentPresetId: envPresetId ?? null,
      stage: 'VIDEO_GENERATION',
    });
    setBanner(null);
  };

  const effectiveCharSheet = activeTab.useCharacterSheet
    ? selectedCharSheet
    : null;

  const selectedVideoGarment = useMemo(() => {
    const kitId =
      effectiveCharSheet?.productKitId ?? selectedGarment?.id ?? null;
    if (!kitId) return null;
    return garments.find((g) => g.id === kitId) ?? null;
  }, [garments, effectiveCharSheet?.productKitId, selectedGarment?.id]);

  const videoCastIds = useMemo(
    () =>
      activeTab.multiCharacterMode && !activeTab.useCharacterSheet
        ? activeMultiAvatarIds
        : [],
    [
      activeTab.multiCharacterMode,
      activeTab.useCharacterSheet,
      activeMultiAvatarIds,
    ],
  );
  const videoCastProductKitIds = useMemo(
    () =>
      // Kits without photos are never sent to the video model, so nobody can wear them
      (activeTab.multiProductMode
        ? activeMultiProductKitIds
        : selectedVideoGarment
          ? [selectedVideoGarment.id]
          : []
      ).filter(
        (kitId) =>
          (garments.find((garment) => garment.id === kitId)?.assets.length ??
            0) > 0,
      ),
    [
      activeTab.multiProductMode,
      activeMultiProductKitIds,
      selectedVideoGarment,
      garments,
    ],
  );
  const videoCastOutfits = useMemo(
    () =>
      resolveStudioCastOutfits({
        castIds: videoCastIds,
        productKitIds: videoCastProductKitIds,
        savedAssignments: activeTab.castOutfitAssignments,
      }),
    [videoCastIds, videoCastProductKitIds, activeTab.castOutfitAssignments],
  );
  const unwornCastProductKitIds =
    videoCastIds.length > 0
      ? findUnwornProductKitIds({
          outfits: videoCastOutfits,
          productKitIds: videoCastProductKitIds,
        })
      : [];
  const videoCastOutfitPayload = useMemo(
    () =>
      videoCastIds.length > 0
        ? {
            castOutfitAssignments: toStudioCastOutfitAssignments(
              videoCastOutfits,
              videoCastIds,
            ),
          }
        : {},
    [videoCastIds, videoCastOutfits],
  );
  const videoCastOutfitKey = buildStudioCastOutfitKey(
    videoCastIds,
    videoCastOutfits,
  );

  const handleToggleCastOutfit = (castId: string, kitId: string) => {
    const nextOutfits = toggleStudioCastOutfit({
      outfits: videoCastOutfits,
      castId,
      kitId,
    });
    if (nextOutfits === videoCastOutfits) return;
    // Switching back to an earlier assignment must re-run the auto prompt,
    // otherwise the prompt written for the other pairing would be sent.
    clearAutoAttemptedKey(
      videoPromptInputKey.replace(
        videoCastOutfitKey,
        buildStudioCastOutfitKey(videoCastIds, nextOutfits),
      ),
    );
    patchActiveTab({ castOutfitAssignments: nextOutfits });
  };

  const selectedVideoProductAssets = useMemo(() => {
    if (!selectedVideoGarment) return [];
    const charMeta = (effectiveCharSheet?.metadata ?? {}) as Record<
      string,
      unknown
    >;
    const savedIds =
      effectiveCharSheet?.productKitId === selectedVideoGarment.id &&
      Array.isArray(charMeta.productAssetIds)
        ? charMeta.productAssetIds.filter(
            (v): v is string => typeof v === 'string',
          )
        : [];
    if (savedIds.length > 0) {
      const filtered = selectedVideoGarment.assets.filter((a) =>
        savedIds.includes(a.id),
      );
      if (filtered.length > 0) return filtered;
    }
    if (selectedGarment && selectedVideoGarment.id === selectedGarment.id) {
      const filtered = selectedVideoGarment.assets.filter((a) =>
        includedAssetIdSet.has(a.id),
      );
      if (filtered.length > 0) return filtered;
    }
    return selectedVideoGarment.assets;
  }, [
    selectedVideoGarment,
    effectiveCharSheet,
    selectedGarment,
    includedAssetIdSet,
  ]);

  const refVideoVersion = useMemo(() => {
    const path = selectedRefVideo?.streamPath ?? '';
    const match = /[?&]v=([^&]+)/.exec(path);
    return match?.[1] ?? '';
  }, [selectedRefVideo?.streamPath]);

  const videoPromptInputKey = useMemo(
    () =>
      [
        activeTab.companyId ?? '',
        activeTab.useCharacterSheet ? 'char' : 'direct',
        effectiveCharSheet?.id ?? '',
        selectedVideoProductAssets.map((a) => a.id).join(','),
        selectedRefVideo?.id ?? '',
        refVideoVersion,
        activeTab.videoModelKey,
        videoCastProductKitIds.join(','),
        videoCastOutfitKey,
      ].join('|'),
    [
      activeTab.companyId,
      activeTab.useCharacterSheet,
      effectiveCharSheet?.id,
      videoCastProductKitIds,
      videoCastOutfitKey,
      selectedVideoProductAssets,
      selectedRefVideo?.id,
      refVideoVersion,
      activeTab.videoModelKey,
    ],
  );

  const handleAnalyzeVideoPrompt = useCallback(
    async (opts?: {
      forceReanalyzeVideo?: boolean;
      forceReanalyzeImages?: boolean;
      auto?: boolean;
    }) => {
      if (!activeTab.companyId || !selectedRefVideo) return;
      const targetTabId = activeTab.id;
      const targetKey = videoPromptInputKey;
      markAutoAttemptedKey(targetKey);
      if (!opts?.auto) {
        setBanner(null);
      }
      setAnalyzingPrompt(true);
      try {
        const videoProductAssetIds = selectedVideoProductAssets.map(
          (a) => a.id,
        );
        const multiCharSheetIds =
          activeTab.multiCharacterMode && activeTab.useCharacterSheet
            ? Array.from(
                new Set([
                  ...(effectiveCharSheet ? [effectiveCharSheet.id] : []),
                  ...(activeTab.selectedCharacterAssetIds ?? []),
                ]),
              )
            : [];
        const res = await analyzeVideoPromptMutation({
          variables: {
            input: {
              companyId: activeTab.companyId,
              referenceVideoId: selectedRefVideo.id,
              characterAssetId: effectiveCharSheet?.id ?? null,
              ...(multiCharSheetIds.length > 0
                ? { characterAssetIds: multiCharSheetIds }
                : {}),
              productKitId: selectedVideoGarment?.id ?? null,
              ...(activeTab.multiProductMode &&
              activeMultiProductKitIds.length > 0
                ? { productKitIds: activeMultiProductKitIds }
                : {}),
              productAssetIds:
                !activeTab.multiProductMode && videoProductAssetIds.length > 0
                  ? videoProductAssetIds
                  : undefined,
              ...(activeTab.multiCharacterMode &&
              !activeTab.useCharacterSheet &&
              activeMultiAvatarIds.length > 0
                ? { castingPresetIds: activeMultiAvatarIds }
                : {}),
              ...videoCastOutfitPayload,
              environmentPresetId:
                !effectiveCharSheet || activeTab.multiEnvironmentMode
                  ? activeTab.selectedEnvironmentPresetId ?? null
                  : undefined,
              ...(activeTab.multiEnvironmentMode &&
              activeMultiEnvironmentIds.length > 0
                ? { environmentPresetIds: activeMultiEnvironmentIds }
                : {}),
              modelKey: activeTab.videoModelKey,
              environmentOverride:
                activeTab.videoEnvironmentOverride.trim() || undefined,
              customNotes: activeTab.videoCustomNotes.trim() || undefined,
              forceReanalyzeVideo: opts?.forceReanalyzeVideo ?? false,
              forceReanalyzeImages: opts?.forceReanalyzeImages ?? false,
              ...(effectivePromptModelId
                ? { promptModelId: effectivePromptModelId }
                : {}),
            },
          },
        });
        const analyzed = res.data?.analyzeDeliveryStudioVideoPrompt;
        if (analyzed?.prompt) {
          setTabsState((prev) => ({
            ...prev,
            tabs: prev.tabs.map((t) =>
              t.id === targetTabId
                ? {
                    ...t,
                    videoMasterPrompt: analyzed.prompt,
                    geminiPromptMeta: {
                      source: analyzed.source,
                      modelId: analyzed.modelId,
                      summary: analyzed.summary,
                      key: targetKey,
                      videoFromCache: analyzed.videoAnalysisFromCache,
                      cachedImageCount: analyzed.cachedImageCount,
                      newlyAnalyzedImageCount: analyzed.newlyAnalyzedImageCount,
                      analyzedAt:
                        analyzed.videoAnalyzedAt ?? new Date().toISOString(),
                    },
                  }
                : t,
            ),
          }));
          if (
            analyzed.videoAnalysisSaved ||
            (analyzed.newlyAnalyzedImageCount ?? 0) > 0
          ) {
            void workspaceQuery.refetch();
          }
          if (!opts?.auto) {
            setBanner({
              tone: 'info',
              text: analyzed.summary,
            });
          }
        }
      } catch (err) {
        setBanner({
          tone: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Could not analyze media with Gemini.',
        });
      } finally {
        setAnalyzingPrompt(false);
      }
    },
    [
      activeTab.companyId,
      activeTab.id,
      activeTab.selectedEnvironmentPresetId,
      activeTab.videoModelKey,
      activeTab.videoEnvironmentOverride,
      activeTab.videoCustomNotes,
      selectedRefVideo,
      selectedVideoProductAssets,
      selectedVideoGarment?.id,
      effectiveCharSheet,
      effectivePromptModelId,
      videoPromptInputKey,
      videoCastOutfitPayload,
      activeMultiAvatarIds,
      activeMultiProductKitIds,
      markAutoAttemptedKey,
      analyzeVideoPromptMutation,
      workspaceQuery,
    ],
  );

  // Automatic one-shot media analysis when entering Step 2 or when selected media changes.
  // Never repeats for the same media key, and never overwrites a user-typed prompt when no AI meta exists.
  useEffect(() => {
    if (activeTab.stage !== 'VIDEO_GENERATION') return;
    if (!activeTab.autoPromptWithGemini) return;
    if (!workspace?.providerConfig?.geminiConfigured) return;
    if (!activeTab.companyId || !selectedRefVideo) return;
    const hasVisualInputs = Boolean(
      effectiveCharSheet || selectedVideoProductAssets.length > 0,
    );
    if (!hasVisualInputs) return;
    if (analyzingPrompt || refiningPrompt) return;
    if (activeTab.geminiPromptMeta?.key === videoPromptInputKey) return;
    if (
      !activeTab.geminiPromptMeta &&
      activeTab.videoMasterPrompt.trim().length > 0
    ) {
      return;
    }
    if (autoAttemptedKeys.has(videoPromptInputKey)) return;

    void handleAnalyzeVideoPrompt({ auto: true });
  }, [
    activeTab.stage,
    activeTab.autoPromptWithGemini,
    activeTab.companyId,
    activeTab.geminiPromptMeta,
    activeTab.videoMasterPrompt,
    workspace?.providerConfig?.geminiConfigured,
    selectedRefVideo,
    effectiveCharSheet,
    selectedVideoProductAssets.length,
    analyzingPrompt,
    refiningPrompt,
    videoPromptInputKey,
    autoAttemptedKeys,
    handleAnalyzeVideoPrompt,
  ]);

  const handleChangePromptModel = async (nextModelId: string) => {
    const clean = nextModelId.trim();
    if (!clean) return;
    setLocalPromptModelOverride(clean);
    if (!workspace?.canManageProviders) {
      return;
    }
    setSavingPromptModel(true);
    try {
      await saveProviderConfigMutation({
        variables: {
          input: { geminiModelId: clean },
        },
      });
      await workspaceQuery.refetch();
      setLocalPromptModelOverride(null);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not save prompting model.',
      });
    } finally {
      setSavingPromptModel(false);
    }
  };

  const handleRefineVideoPrompt = async (
    editInstruction: string,
  ): Promise<boolean> => {
    if (!activeTab.companyId || !activeTab.videoMasterPrompt.trim()) {
      return false;
    }
    const targetTabId = activeTab.id;
    const targetKey = videoPromptInputKey;
    setBanner(null);
    setRefiningPrompt(true);
    try {
      const res = await refineVideoPromptMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            currentPrompt: activeTab.videoMasterPrompt,
            editInstruction,
            modelKey: activeTab.videoModelKey,
            ...(effectivePromptModelId
              ? { promptModelId: effectivePromptModelId }
              : {}),
          },
        },
      });
      const refined = res.data?.refineDeliveryStudioVideoPrompt;
      if (refined?.prompt) {
        markAutoAttemptedKey(targetKey);
        setTabsState((prev) => ({
          ...prev,
          tabs: prev.tabs.map((t) =>
            t.id === targetTabId
              ? {
                  ...t,
                  videoMasterPrompt: refined.prompt,
                  geminiPromptMeta: {
                    ...(t.geminiPromptMeta ?? {
                      source: 'GEMINI',
                      modelId: refined.modelId,
                      summary: refined.summary,
                      key: targetKey,
                    }),
                    modelId:
                      refined.modelId ?? t.geminiPromptMeta?.modelId ?? null,
                    summary: refined.summary,
                    key: targetKey,
                  },
                }
              : t,
          ),
        }));
        return true;
      }
      return false;
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not update prompt with AI.',
      });
      return false;
    } finally {
      setRefiningPrompt(false);
    }
  };

  const handleDeleteReferenceVideo = async (videoId: string) => {
    setBanner(null);
    setDeletingRefVideoId(videoId);
    try {
      await archiveReferenceVideoMutation({ variables: { id: videoId } });
      setConfirmDeleteRefVideoId(null);
      if (activeTab.selectedReferenceVideoId === videoId) {
        patchActiveTab({
          selectedReferenceVideoId: null,
          geminiPromptMeta: null,
        });
      }
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: 'Reference video deleted.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not delete reference video.',
      });
    } finally {
      setDeletingRefVideoId(null);
    }
  };

  const handleDeleteVideoAsset = async (assetId: string) => {
    setBanner(null);
    setDeletingAssetId(assetId);
    try {
      await archiveAssetMutation({ variables: { assetId } });
      setConfirmDeleteAssetId(null);
      if (activeTab.selectedVideoAssetId === assetId) {
        const remaining = generatedVideos.find((v) => v.id !== assetId) ?? null;
        patchActiveTab({ selectedVideoAssetId: remaining?.id ?? null });
      }
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: 'Video deleted.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not delete video.',
      });
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleRenameProductKit = async (kit: StudioProductKitDTO) => {
    const cleanName = kitNameDraft.trim();
    if (!cleanName || !activeTab.companyId) return;
    setBanner(null);
    setSavingKitName(true);
    try {
      await upsertProductMutation({
        variables: {
          input: {
            id: kit.id,
            companyId: activeTab.companyId,
            projectId: activeTab.projectId ?? null,
            name: cleanName,
          },
        },
      });
      setRenamingKitId(null);
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: `Renamed product to "${cleanName}".` });
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not rename product.',
      });
    } finally {
      setSavingKitName(false);
    }
  };

  const handleDeleteProductKit = async (kitId: string) => {
    setBanner(null);
    setDeletingKitId(kitId);
    try {
      await archiveProductKitMutation({ variables: { id: kitId } });
      setConfirmDeleteKitId(null);
      if (activeTab.selectedProductKitId === kitId) {
        const nextKit = garments.find((g) => g.id !== kitId) ?? null;
        patchActiveTab({
          selectedProductKitId: nextKit?.id ?? null,
          selectedProductAssetIds: nextKit?.assets.map((a) => a.id) ?? [],
        });
      }
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: 'Product kit archived.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not archive product.',
      });
    } finally {
      setDeletingKitId(null);
    }
  };

  const handleDeleteCharacterSheet = async (assetId: string) => {
    setBanner(null);
    setDeletingSheetId(assetId);
    try {
      await archiveAssetMutation({ variables: { assetId } });
      setConfirmDeleteSheetId(null);
      if (lightboxSheet?.id === assetId) {
        setLightboxSheet(null);
      }
      if (activeTab.selectedCharacterAssetId === assetId) {
        const nextSheet =
          characterSheets.find((c) => c.id !== assetId) ?? null;
        patchActiveTab({ selectedCharacterAssetId: nextSheet?.id ?? null });
      }
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: 'Character sheet deleted.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not delete character sheet.',
      });
    } finally {
      setDeletingSheetId(null);
    }
  };

  const handleRetryFailedJob = async (jobId: string) => {
    setBanner(null);
    setRetryingJobId(jobId);
    try {
      await retryJobMutation({ variables: { jobId } });
      setDismissedFailedJobIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
      await workspaceQuery.refetch();
      setBanner({ tone: 'info', text: 'Job re-queued.' });
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not retry job.',
      });
    } finally {
      setRetryingJobId(null);
    }
  };

  const handleGenerateVideo = async () => {
    if (!activeTab.companyId || !selectedRefVideo) return;
    setBanner(null);
    setBusyGenerate(true);
    try {
      const modelKeys =
        activeTab.compareMode && activeTab.compareModelKey !== activeTab.videoModelKey
          ? [activeTab.videoModelKey, activeTab.compareModelKey]
          : [activeTab.videoModelKey];
      const videoProductAssetIds = selectedVideoProductAssets.map((a) => a.id);
      const multiCharSheetIds =
        activeTab.multiCharacterMode && activeTab.useCharacterSheet
          ? Array.from(
              new Set([
                ...(effectiveCharSheet ? [effectiveCharSheet.id] : []),
                ...(activeTab.selectedCharacterAssetIds ?? []),
              ]),
            )
          : [];
      await generateVideoMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            projectId: activeTab.projectId,
            referenceVideoId: selectedRefVideo.id,
            characterAssetId: effectiveCharSheet?.id ?? null,
            ...(multiCharSheetIds.length > 0
              ? { characterAssetIds: multiCharSheetIds }
              : {}),
            productKitId: selectedVideoGarment?.id ?? null,
            ...(activeTab.multiProductMode && activeMultiProductKitIds.length > 0
              ? { productKitIds: activeMultiProductKitIds }
              : {}),
            productAssetIds:
              !activeTab.multiProductMode && videoProductAssetIds.length > 0
                ? videoProductAssetIds
                : undefined,
            ...(activeTab.multiCharacterMode &&
            !activeTab.useCharacterSheet &&
            activeMultiAvatarIds.length > 0
              ? { castingPresetIds: activeMultiAvatarIds }
              : {}),
            ...videoCastOutfitPayload,
            environmentPresetId:
              !effectiveCharSheet || activeTab.multiEnvironmentMode
                ? activeTab.selectedEnvironmentPresetId ?? null
                : undefined,
            ...(activeTab.multiEnvironmentMode &&
            activeMultiEnvironmentIds.length > 0
              ? { environmentPresetIds: activeMultiEnvironmentIds }
              : {}),
            presetId: activeTab.videoPresetId ?? undefined,
            modelKeys,
            routingMode: activeTab.routingMode,
            masterPrompt: activeTab.videoMasterPrompt.trim() || undefined,
            autoPromptWithGemini: activeTab.autoPromptWithGemini,
            environmentOverride:
              activeTab.videoEnvironmentOverride.trim() || undefined,
            customNotes: activeTab.videoCustomNotes.trim() || undefined,
            aspectRatio: activeTab.videoAspectRatio,
            resolution: activeTab.videoResolution,
            durationSec: activeTab.videoDurationSec,
            generateAudio: activeTab.generateAudio,
          },
        },
      });
      setBanner({
        tone: 'info',
        text:
          activeTab.autoPromptWithGemini && !activeTab.videoMasterPrompt.trim()
            ? 'Gemini analyzed your inputs & queued AI Video generation…'
            : effectiveCharSheet
              ? 'Generating AI Video in the locked environment…'
              : 'Generating AI Video directly from Product Photos + Reference Video…',
      });
      await workspaceQuery.refetch();
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not start AI Video generation.',
      });
    } finally {
      setBusyGenerate(false);
    }
  };

  const handleApproveVideoAndContinue = async (video: StudioAssetDTO) => {
    setBanner(null);
    try {
      if (!video.approved) {
        await approveAssetMutation({
          variables: { assetId: video.id, approved: true },
        });
      }
      patchActiveTab({
        selectedVideoAssetId: video.id,
        stage: 'TEXT_HOOKS',
      });
      await workspaceQuery.refetch();
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve video.',
      });
    }
  };

  const handleRunBatch = async () => {
    if (!activeTab.companyId || activeTab.batchRows.length === 0) return;
    setBanner(null);
    setBusyGenerate(true);
    try {
      const validItems = activeTab.batchRows
        .filter((r) => r.referenceVideoId)
        .map((r) => ({
          title: r.title || undefined,
          referenceVideoId: r.referenceVideoId,
          characterAssetId: r.characterAssetId || null,
          productKitId: r.productKitId || null,
        }));
      if (validItems.length === 0) {
        throw new Error('Pick a reference video for at least one batch row.');
      }
      await batchVideosMutation({
        variables: {
          input: {
            companyId: activeTab.companyId,
            projectId: activeTab.projectId,
            modelKey: activeTab.videoModelKey,
            routingMode: activeTab.routingMode,
            resolution: activeTab.videoResolution,
            durationSec: activeTab.videoDurationSec,
            generateAudio: activeTab.generateAudio,
            items: validItems,
          },
        },
      });
      setBanner({
        tone: 'info',
        text: `Queued ${validItems.length} batch video${validItems.length === 1 ? '' : 's'}.`,
      });
      await workspaceQuery.refetch();
    } catch (err) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Batch generation failed.',
      });
    } finally {
      setBusyGenerate(false);
    }
  };

  // Resolve primary provider for accurate pricing preview
  const effectiveProvider = useMemo<StudioProviderId>(() => {
    if (activeTab.routingMode === 'WAVESPEED_ONLY') return 'wavespeed';
    if (activeTab.routingMode === 'KIE_ONLY') return 'kie';
    const cfg = workspace?.providerConfig;
    if (cfg) {
      if (cfg.defaultRoutingMode === 'KIE_ONLY') return 'kie';
      if (cfg.defaultRoutingMode === 'WAVESPEED_ONLY') return 'wavespeed';
      if (cfg.wavespeedConfigured && cfg.wavespeedEnabled) return 'wavespeed';
      if (cfg.kieConfigured && cfg.kieEnabled) return 'kie';
    }
    return 'wavespeed';
  }, [activeTab.routingMode, workspace?.providerConfig]);

  const sheetCost = formatCredits(
    estimateModelCredits(currentImageModel, {
      resolution: activeTab.imageResolution,
      count: activeTab.imageCandidateCount,
      provider: effectiveProvider,
    }),
  );

  const estimatedVideoCredits = useMemo(() => {
    const refDur = effectiveRefDurationSec ?? activeTab.videoDurationSec;
    const primary = estimateModelCredits(currentVideoModel, {
      resolution: activeTab.videoResolution,
      durationSec: activeTab.videoDurationSec,
      referenceVideoDurationSec: selectedRefVideo ? refDur : null,
      provider: effectiveProvider,
    });
    const compare = compareVideoModel
      ? estimateModelCredits(compareVideoModel, {
          resolution: activeTab.videoResolution,
          durationSec: activeTab.videoDurationSec,
          referenceVideoDurationSec: selectedRefVideo ? refDur : null,
          provider: effectiveProvider,
        })
      : 0;
    return Math.round((primary + compare) * 100) / 100;
  }, [
    currentVideoModel,
    compareVideoModel,
    activeTab.videoResolution,
    activeTab.videoDurationSec,
    effectiveRefDurationSec,
    selectedRefVideo,
    effectiveProvider,
  ]);
  const videoCost = formatCredits(estimatedVideoCredits);

  const videoCostCaption = useMemo(() => {
    const providerPrefix = workspace?.isAdmin
      ? `${effectiveProvider === 'kie' ? 'Kie.ai' : 'WaveSpeedAI'} · `
      : '';
    const modelLabel = currentVideoModel?.label ?? activeTab.videoModelKey;
    const outSec = activeTab.videoDurationSec;
    if (
      selectedRefVideo &&
      currentVideoModel?.pricing.billsInputVideoDuration
    ) {
      const refSec = Math.ceil(effectiveRefDurationSec ?? outSec);
      const minRatio = currentVideoModel.pricing.minRefVideoRatioOfOutput ?? 0;
      const refWeight = currentVideoModel.pricing.inputVideoDurationWeight ?? 1;
      const billedIn = Math.max(
        2,
        Math.min(currentVideoModel.capabilities.maxInputVideoSec ?? 15, refSec),
        minRatio ? Math.ceil(outSec * minRatio) : 0,
      );
      const weightedRefSec = Math.round(billedIn * refWeight * 100) / 100;
      const totalBilled = Math.round((outSec + weightedRefSec) * 100) / 100;
      const refDetail =
        refWeight !== 1
          ? `${billedIn}s ref (${Math.round(refWeight * 100)}%)`
          : `${billedIn}s ref`;
      return `${providerPrefix}${modelLabel} · ${activeTab.videoResolution} · ${refDetail} + ${outSec}s out (${totalBilled}s billed)${compareVideoModel ? ` + ${compareVideoModel.label}` : ''}`;
    }
    return `${providerPrefix}${modelLabel} · ${activeTab.videoResolution} · ${outSec}s output${compareVideoModel ? ` + ${compareVideoModel.label}` : ''}`;
  }, [
    workspace?.isAdmin,
    effectiveProvider,
    currentVideoModel,
    compareVideoModel,
    activeTab.videoModelKey,
    activeTab.videoResolution,
    activeTab.videoDurationSec,
    selectedRefVideo,
    effectiveRefDurationSec,
  ]);

  const activeCharJobs = activeJobs.filter(
    (j) =>
      j.jobKind === 'CHARACTER_SHEET' && j.companyId === activeTab.companyId,
  );
  const activeVideoJobs = activeJobs.filter(
    (j) =>
      j.jobKind === 'VIDEO_GENERATION' && j.companyId === activeTab.companyId,
  );
  // Hide stale failure cards once a newer video job is active or completed, or after 30 min, or when dismissed
  const recentFailedVideoJobs = useMemo(() => {
    const companyVideoJobs = (workspace?.jobs ?? []).filter(
      (j) =>
        j.jobKind === 'VIDEO_GENERATION' && j.companyId === activeTab.companyId,
    );
    const latestHealthyTs = companyVideoJobs
      .filter((j) =>
        ['QUEUED', 'STAGING', 'PROCESSING', 'DOWNLOADING', 'COMPLETED'].includes(
          j.status,
        ),
      )
      .reduce((max, j) => {
        const ts = Date.parse(j.createdAt || '');
        return Number.isFinite(ts) && ts > max ? ts : max;
      }, 0);
    const cutoffTs = Date.now() - 30 * 60 * 1000;

    return companyVideoJobs
      .filter((j) => {
        if (j.status !== 'FAILED') return false;
        if (dismissedFailedJobIds.has(j.id)) return false;
        const ts = Date.parse(j.createdAt || '');
        if (!Number.isFinite(ts)) return false;
        if (ts < cutoffTs) return false;
        if (latestHealthyTs > 0 && ts < latestHealthyTs) return false;
        return true;
      })
      .slice(0, 2);
  }, [workspace?.jobs, activeTab.companyId, dismissedFailedJobIds]);

  const plannedVideoApiSnapshot = useMemo<StudioApiRequestSnapshotDTO>(() => {
    const model = currentVideoModel;
    const usesAtTokens =
      model?.capabilities.usesAtMentionTokens ??
      activeTab.videoModelKey.startsWith('seedance');
    const imgPrefix = usesAtTokens ? '@image' : 'Image ';
    const vidPrefix = usesAtTokens ? '@video' : 'Video ';
    const maxImages = model?.capabilities.maxReferenceImages ?? 9;

    const images: StudioApiInputImageRefDTO[] = [];
    if (effectiveCharSheet) {
      images.push({
        index: 1,
        token: `${imgPrefix}1`,
        role: 'CHARACTER_SHEET',
        label: effectiveCharSheet.title || 'Character Sheet',
        fileName: `character-${effectiveCharSheet.id}.png`,
        mimeType: effectiveCharSheet.mimeType,
        mediaPath: effectiveCharSheet.mediaPath,
        stagedUrl: null,
      });
    }
    const maxProductImgs = Math.max(0, maxImages - images.length);
    for (const item of selectedVideoProductAssets.slice(0, maxProductImgs)) {
      const idx = images.length + 1;
      images.push({
        index: idx,
        token: `${imgPrefix}${idx}`,
        role: 'PRODUCT',
        label: item.label || item.role || `Product Image ${idx}`,
        fileName: item.originalFileName || `${item.role.toLowerCase()}.png`,
        mimeType: item.mimeType,
        mediaPath: item.imagePath,
        stagedUrl: null,
      });
    }

    const videos: StudioApiInputVideoRefDTO[] = selectedRefVideo
      ? [
          {
            index: 1,
            token: `${vidPrefix}1`,
            role: 'REFERENCE_VIDEO',
            label: selectedRefVideo.title || selectedRefVideo.originalFileName,
            fileName: selectedRefVideo.originalFileName,
            mimeType: selectedRefVideo.mimeType,
            durationSec: effectiveRefDurationSec ?? null,
            mediaPath: selectedRefVideo.streamPath,
            thumbnailPath: selectedRefVideo.thumbnailPath,
            stagedUrl: null,
          },
        ]
      : [];

    const selectedVideoPreset =
      videoPresets.find((p) => p.id === activeTab.videoPresetId) ??
      videoPresets.find((p) => p.isDefault) ??
      videoPresets[0] ??
      null;
    const charMeta = (effectiveCharSheet?.metadata ?? {}) as Record<
      string,
      unknown
    >;
    const envPrompt =
      activeTab.videoEnvironmentOverride.trim() ||
      (typeof charMeta.environmentPrompt === 'string' &&
      charMeta.environmentPrompt.trim()
        ? charMeta.environmentPrompt.trim()
        : selectedEnvironment?.masterPrompt ||
          (effectiveCharSheet
            ? `the exact environment and lighting shown in the Character Sheet (${imgPrefix}1)`
            : `the exact environment and lighting shown in the reference video (${vidPrefix}1)`));
    const productName =
      selectedVideoGarment?.name ||
      effectiveCharSheet?.title ||
      'featured garment';
    const productRefs = images.filter((i) => i.role === 'PRODUCT');
    const prodRefList =
      productRefs.length > 0
        ? productRefs.map((i) => i.token).join(' and ')
        : `${imgPrefix}1`;
    const rawTemplate =
      activeTab.videoMasterPrompt.trim() ||
      (effectiveCharSheet
        ? selectedVideoPreset?.masterPrompt ||
          `Recreate ${vidPrefix}1 shot for shot, keeping exact camera motion, pacing, and subject actions. Replace the subject and outfit with the model from ${imgPrefix}1 wearing the exact ${productName}. Keep the scene in ${envPrompt}.`
        : `Recreate ${vidPrefix}1 shot for shot, keeping the same person, camera motion, pacing, and subject actions. Replace the featured garment/product in ${vidPrefix}1 with the exact ${productName} shown in ${prodRefList}. Keep the scene in ${envPrompt}.`);
    const previewBase = rawTemplate
      .replace(/\{\{\s*product_name\s*\}\}/g, productName)
      .replace(/\{\{\s*environment\s*\}\}/g, envPrompt)
      .replace(
        /\{\{\s*custom_notes\s*\}\}/g,
        activeTab.videoCustomNotes.trim(),
      )
      .replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, '')
      .trim();

    const refParts: string[] = [];
    if (effectiveCharSheet) {
      refParts.push(
        `${imgPrefix}1 is the Character Sheet (locked model identity, outfit fit, and environment)`,
      );
    }
    if (productRefs.length > 0) {
      refParts.push(
        `${productRefs.map((i) => i.token).join(', ')} ${productRefs.length === 1 ? 'is the exact product photo' : 'are exact product photos'} of "${productName}" (match every front/back graphic, logo, neckline, and fabric detail)`,
      );
    }
    if (selectedRefVideo) {
      refParts.push(
        `${vidPrefix}1 is the reference video (preserve exact camera angles, subject motion, shot transitions, and pacing)`,
      );
    }
    const previewPrompt =
      refParts.length > 0 && !/(?:@?image\s*2\b)/i.test(previewBase)
        ? `${previewBase}\nReference inputs: ${refParts.join('; ')}.`
        : previewBase;

    return {
      capturedAt: new Date().toISOString(),
      provider: effectiveProvider,
      endpoint: null,
      modelKey: activeTab.videoModelKey,
      modelLabel: model?.label ?? activeTab.videoModelKey,
      routingMode: activeTab.routingMode,
      failoverTriggered: false,
      externalTaskId: null,
      prompt: previewPrompt,
      images,
      videos,
      rawPayload: null,
    };
  }, [
    currentVideoModel,
    effectiveProvider,
    effectiveRefDurationSec,
    activeTab.videoModelKey,
    activeTab.videoPresetId,
    activeTab.videoMasterPrompt,
    activeTab.videoEnvironmentOverride,
    activeTab.videoCustomNotes,
    activeTab.routingMode,
    effectiveCharSheet,
    selectedVideoProductAssets,
    selectedRefVideo,
    videoPresets,
    selectedEnvironment,
    selectedVideoGarment,
  ]);

  const resolveVideoApiSnapshot = useCallback(
    (
      vid: StudioAssetDTO,
    ): { snapshot: StudioApiRequestSnapshotDTO; legacyNote?: string } => {
      const meta = (vid.metadata ?? {}) as Record<string, unknown>;
      const recorded = meta.apiRequest as
        | StudioApiRequestSnapshotDTO
        | undefined;
      if (recorded && typeof recorded === 'object') {
        return { snapshot: recorded };
      }

      // Graceful reconstruction for videos generated before API payload snapshotting
      const usesAtTokens = vid.modelKey.startsWith('seedance');
      const imgPrefix = usesAtTokens ? '@image' : 'Image ';
      const vidPrefix = usesAtTokens ? '@video' : 'Video ';
      const images: StudioApiInputImageRefDTO[] = [];

      const charSheet = vid.characterAssetId
        ? characterSheets.find((c) => c.id === vid.characterAssetId) ?? null
        : null;
      if (charSheet) {
        images.push({
          index: 1,
          token: `${imgPrefix}1`,
          role: 'CHARACTER_SHEET',
          label: charSheet.title || 'Character Sheet',
          fileName: `character-${charSheet.id}.png`,
          mimeType: charSheet.mimeType,
          mediaPath: charSheet.mediaPath,
          stagedUrl: null,
        });
      }

      const kit = vid.productKitId
        ? garments.find((g) => g.id === vid.productKitId) ?? null
        : null;
      if (kit) {
        for (const item of kit.assets) {
          const idx = images.length + 1;
          images.push({
            index: idx,
            token: `${imgPrefix}${idx}`,
            role: 'PRODUCT',
            label: item.label || item.role || `Product Image ${idx}`,
            fileName: item.originalFileName || `${item.role.toLowerCase()}.png`,
            mimeType: item.mimeType,
            mediaPath: item.imagePath,
            stagedUrl: null,
          });
        }
      }

      const refVid = vid.referenceVideoId
        ? referenceVideos.find((r) => r.id === vid.referenceVideoId) ?? null
        : null;
      const videos: StudioApiInputVideoRefDTO[] = refVid
        ? [
            {
              index: 1,
              token: `${vidPrefix}1`,
              role: 'REFERENCE_VIDEO',
              label: refVid.title || refVid.originalFileName,
              fileName: refVid.originalFileName,
              mimeType: refVid.mimeType,
              durationSec: refVid.mediaMeta?.durationSec ?? null,
              mediaPath: refVid.streamPath,
              thumbnailPath: refVid.thumbnailPath,
              stagedUrl: null,
            },
          ]
        : [];

      const modelSpec = videoModels.find((m) => m.key === vid.modelKey);
      const provider: 'wavespeed' | 'kie' | null =
        vid.providerUsed === 'wavespeed' || vid.providerUsed === 'kie'
          ? vid.providerUsed
          : null;

      return {
        snapshot: {
          capturedAt: vid.createdAt,
          provider,
          endpoint: null,
          modelKey: vid.modelKey,
          modelLabel: modelSpec?.label ?? vid.modelKey,
          routingMode: 'AUTO_FAILOVER',
          failoverTriggered: Boolean(meta.failoverTriggered),
          externalTaskId:
            typeof meta.externalTaskId === 'string'
              ? meta.externalTaskId
              : null,
          prompt: vid.promptUsed || '',
          images,
          videos,
          rawPayload: null,
        },
        legacyNote:
          'Generated before API payload snapshotting — showing linked Character Sheet, Garment, Reference Video & prompt. New videos also capture exact staged URLs and raw JSON sent to the provider.',
      };
    },
    [characterSheets, garments, referenceVideos, videoModels],
  );

  const stepItems: Array<{ key: StudioStageKey; num: string; label: string }> =
    effectiveLayout === 'GENERAL'
      ? [
          { key: 'CHARACTER_SHEET', num: '1', label: 'Character Sheet' },
          { key: 'VIDEO_GENERATION', num: '2', label: 'AI Video' },
          { key: 'END_SCREENS', num: '3', label: 'End Screens' },
          { key: 'BATCH_MATRIX', num: '4', label: 'Batch' },
          { key: 'TEXT_HOOKS', num: '5', label: 'Text Hooks & Drive' },
        ]
      : [
          { key: 'CHARACTER_SHEET', num: '1', label: 'Character Sheet' },
          { key: 'VIDEO_GENERATION', num: '2', label: 'AI Video' },
          { key: 'END_SCREENS', num: '3', label: 'End Screens' },
          { key: 'TEXT_HOOKS', num: '4', label: 'Text Hooks & Drive' },
        ];

  return (
    <>
      <StyledShell>
        {/* Slim, ultra-clean Top Bar */}
        <StyledTopBar>
          <StyledTabsRow>
            {tabsState.tabs.map((tab) => (
              <StyledTabPill
                key={tab.id}
                data-active={tab.id === activeTab.id}
                onClick={() =>
                  setTabsState((prev) => ({ ...prev, activeTabId: tab.id }))
                }
              >
                <span>{tab.label}</span>
                {tabsState.tabs.length > 1 && (
                  <StyledTabClose
                    type="button"
                    aria-label="Close tab"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPickerTabIds((prev) => {
                        if (!prev.has(tab.id)) return prev;
                        const next = new Set(prev);
                        next.delete(tab.id);
                        return next;
                      });
                      setTabsState((prev) => closeStudioTab(prev, tab.id));
                    }}
                  >
                    ×
                  </StyledTabClose>
                )}
              </StyledTabPill>
            ))}
            <StyledIconButton
              type="button"
              title="Open another client tab"
              onClick={() => {
                const next = createEmptyStudioTab({ label: 'New Tab' });
                setPickerTabIds((prev) => {
                  const updated = new Set(prev);
                  updated.add(next.id);
                  return updated;
                });
                setClientPickerSearch('');
                setTabsState((prev) => ({
                  activeTabId: next.id,
                  tabs: [...prev.tabs, next],
                }));
              }}
            >
              +
            </StyledIconButton>
          </StyledTabsRow>

          <StyledTopRight>
            <StyledClientSelect
              aria-label="Select Delivery Client"
              value={activeTab.companyId ?? ''}
              onChange={(e) => handleSelectClient(e.target.value)}
            >
              {clients.length === 0 ? (
                <option value="">No Delivery Clients yet</option>
              ) : (
                <>
                  {!activeTab.companyId && (
                    <option value="" disabled>
                      Select a client…
                    </option>
                  )}
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </>
              )}
            </StyledClientSelect>

            {isClothingBrandClient && (
              <StyledClothingBadge>Clothing Brand</StyledClothingBadge>
            )}

            {activeTab.companyId && clientDrive?.connected && (() => {
              const linkedRoots = clientDrive.rootFolders ?? [];
              const extraRootCount = Math.max(0, linkedRoots.length - 1);
              const rootSummary =
                linkedRoots.length > 1
                  ? linkedRoots
                      .map(
                        (f) =>
                          `${f.label ? `${f.label} (${f.name})` : f.name}${f.isDefault ? ' [Default]' : ''}`,
                      )
                      .join(', ')
                  : (clientDrive.rootFolderName ?? 'Linked');

              return (
                <StyledDriveBadgeLink
                  to={`/delivery?view=clients&clientCompany=${encodeURIComponent(activeTab.companyId)}&clientSection=services`}
                  data-mapped={clientDrive.clientMapped ? 'true' : 'false'}
                  title={
                    clientDrive.clientMapped
                      ? `Drive folder${linkedRoots.length > 1 ? 's' : ''}: ${rootSummary} · Cycle: ${clientDrive.activeCycleLabel ?? clientDrive.activeMonthKey ?? 'Current month'} (starts day ${clientDrive.monthStartDay ?? 1})${clientDrive.matchedMonthFolder ? ` · Auto-matched month folder: ${clientDrive.matchedMonthFolder.name}` : ` · Target month: ${clientDrive.expectedMonthFolderName ?? clientDrive.activeMonthKey ?? 'Active month'}`} — Click to configure in Client workspace`
                      : 'No Google Drive folder linked for this client yet — Click to set up in Client workspace'
                  }
                >
                  {clientDrive.clientMapped && clientDrive.rootFolderName
                    ? `📁 ${clientDrive.rootFolderName}${extraRootCount > 0 ? ` (+${extraRootCount})` : ''}${clientDrive.matchedMonthFolder ? ` / ${clientDrive.matchedMonthFolder.name}` : clientDrive.expectedMonthFolderName ? ` / ${clientDrive.expectedMonthFolderName}` : clientDrive.activeMonthKey ? ` / ${clientDrive.activeMonthKey}` : ''}`
                    : '📁 Link Drive folder'}
                </StyledDriveBadgeLink>
              );
            })()}

            {workspace?.myCredits && (
              <StyledIconButton
                type="button"
                title={
                  workspace.isAdmin
                    ? 'Open Admin Credits & Actual Cost Ledger'
                    : workspace.myCredits.isNegative
                      ? 'Soft credit tracking active — you can keep generating; balance is tracked for admin review.'
                      : `AI Studio balance: ${formatCredits(workspace.myCredits.balanceCredits)} (${formatCredits(workspace.myCredits.usedCredits)} used)`
                }
                style={{
                  borderColor: workspace.myCredits.isNegative
                    ? themeCssVariables.color.red7
                    : undefined,
                  color: workspace.myCredits.isNegative
                    ? themeCssVariables.color.red11
                    : undefined,
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 700,
                }}
                onClick={() => {
                  if (workspace.isAdmin) {
                    setCreditsAdminOpen(true);
                  }
                }}
              >
                ⚡ {formatCredits(workspace.myCredits.balanceCredits)}
                {workspace.isAdmin ? ' · Admin' : ''}
              </StyledIconButton>
            )}

            <StyledIconButton
              type="button"
              data-pulse={activeJobs.length > 0}
              onClick={() => setQueueOpen((prev) => !prev)}
            >
              Queue{activeJobs.length > 0 ? ` (${activeJobs.length})` : ''}
            </StyledIconButton>

            <StyledIconButton
              type="button"
              title="Studio settings, models, presets & API keys"
              aria-label="Studio settings"
              onClick={() => setSettingsOpen(true)}
            >
              ⚙
            </StyledIconButton>
          </StyledTopRight>
        </StyledTopBar>

        {/* Clean 3-step Stepper */}
        {activeTab.companyId && (
          <StyledStepperBar>
            {stepItems.map((step) => (
              <StyledStepButton
                key={step.key}
                type="button"
                data-active={activeTab.stage === step.key}
                onClick={() => patchActiveTab({ stage: step.key })}
              >
                <StyledStepNum>{step.num}</StyledStepNum>
                {step.label}
              </StyledStepButton>
            ))}
          </StyledStepperBar>
        )}

        {/* Main Canvas */}
        <StyledCanvas>
          {workspaceQuery.error && (
            <div style={{ marginBottom: 16 }}>
              <StyledMessage
                role="alert"
                data-tone="error"
                style={{
                  alignItems: 'center',
                  display: 'flex',
                  gap: 12,
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  Could not load AI Studio workspace:{' '}
                  {workspaceQuery.error.message || 'Please try again.'}
                </span>
                <StyledSubtleBtn
                  type="button"
                  onClick={() => void workspaceQuery.refetch()}
                >
                  Retry
                </StyledSubtleBtn>
              </StyledMessage>
            </div>
          )}

          {banner && (
            <div style={{ marginBottom: 16 }}>
              <StyledMessage data-tone={banner.tone}>
                {banner.text}
              </StyledMessage>
            </div>
          )}

          {!activeTab.companyId ? (
            clients.length === 0 ? (
              <StyledEmptyState>
                {workspaceQuery.loading ? (
                  'Loading your clients…'
                ) : workspaceQuery.error ? (
                  'Unable to load clients right now. Click Retry above to reconnect.'
                ) : (
                  <>
                    Add a client in the{' '}
                    <Link to="/delivery?view=clients">Clients section</Link> to
                    start creating Character Sheets and AI Videos.
                  </>
                )}
              </StyledEmptyState>
            ) : (
              <StyledClientPicker>
                <StyledClientPickerHeader>
                  <div>
                    <h2>Select a client for this tab</h2>
                    <p>
                      Choose any active client from your Clients section to open
                      their AI Studio workspace.
                    </p>
                  </div>
                  <Link to="/delivery?view=clients">Manage clients →</Link>
                </StyledClientPickerHeader>

                {clients.length > 4 && (
                  <StyledClientPickerSearch
                    type="search"
                    placeholder="Search clients or tags (e.g. Belfort, Clothing Brand)…"
                    value={clientPickerSearch}
                    onChange={(e) => setClientPickerSearch(e.target.value)}
                    autoFocus
                  />
                )}

                {filteredPickerClients.length === 0 ? (
                  <StyledEmptyState>
                    No clients match “{clientPickerSearch}”.
                  </StyledEmptyState>
                ) : (
                  <StyledClientPickerGrid>
                    {filteredPickerClients.map((client) => {
                      const tags = client.tags ?? [];
                      const isAlreadyOpen = openClientIds.has(client.id);
                      return (
                        <StyledClientPickerCard
                          key={client.id}
                          type="button"
                          onClick={() => handleSelectClient(client.id)}
                        >
                          <StyledClientPickerCardTop>
                            <StyledClientPickerAvatar>
                              {initials(client.name) || 'C'}
                            </StyledClientPickerAvatar>
                            <StyledClientPickerName>
                              <strong>{client.name}</strong>
                              <small>
                                {client.projects.length === 1
                                  ? '1 project'
                                  : `${client.projects.length} projects`}
                                {isAlreadyOpen ? ' · Open in another tab' : ''}
                              </small>
                            </StyledClientPickerName>
                          </StyledClientPickerCardTop>

                          {tags.length > 0 && (
                            <StyledClientPickerTags>
                              {tags.map((tag) => (
                                <StyledClientPickerTag
                                  key={tag}
                                  data-clothing={isClothingTagLabel(tag)}
                                >
                                  {tag}
                                </StyledClientPickerTag>
                              ))}
                            </StyledClientPickerTags>
                          )}
                        </StyledClientPickerCard>
                      );
                    })}
                  </StyledClientPickerGrid>
                )}
              </StyledClientPicker>
            )
          ) : activeTab.stage === 'CHARACTER_SHEET' ? (
            /* ================= STEP 1: CHARACTER SHEET ================= */
            <StyledTwoCol>
              <StyledBuilderStack>
                <StyledMultiModeBar>
                  <StyledMultiModeLabel>Scene Modes</StyledMultiModeLabel>
                  <StyledMultiModeGroup>
                    <StyledMultiModePill
                      type="button"
                      data-on={activeTab.multiProductMode ? 'true' : 'false'}
                      onClick={() =>
                        patchActiveTab({
                          multiProductMode: !activeTab.multiProductMode,
                          selectedProductKitIds:
                            !activeTab.multiProductMode && selectedGarment
                              ? Array.from(
                                  new Set([
                                    selectedGarment.id,
                                    ...(activeTab.selectedProductKitIds ?? []),
                                  ]),
                                )
                              : activeTab.selectedProductKitIds,
                        })
                      }
                    >
                      {activeTab.multiProductMode ? '✓ ' : ''}Multi-Product
                    </StyledMultiModePill>
                    <StyledMultiModePill
                      type="button"
                      data-on={activeTab.multiCharacterMode ? 'true' : 'false'}
                      onClick={() =>
                        patchActiveTab({
                          multiCharacterMode: !activeTab.multiCharacterMode,
                          selectedAvatarPresetIds:
                            !activeTab.multiCharacterMode && selectedAvatar
                              ? Array.from(
                                  new Set([
                                    selectedAvatar.id,
                                    ...(activeTab.selectedAvatarPresetIds ?? []),
                                  ]),
                                )
                              : activeTab.selectedAvatarPresetIds,
                        })
                      }
                    >
                      {activeTab.multiCharacterMode ? '✓ ' : ''}Multi-Character
                    </StyledMultiModePill>
                    <StyledMultiModePill
                      type="button"
                      data-on={
                        activeTab.multiEnvironmentMode ? 'true' : 'false'
                      }
                      onClick={() =>
                        patchActiveTab({
                          multiEnvironmentMode: !activeTab.multiEnvironmentMode,
                          selectedEnvironmentPresetIds:
                            !activeTab.multiEnvironmentMode &&
                            selectedEnvironment
                              ? Array.from(
                                  new Set([
                                    selectedEnvironment.id,
                                    ...(activeTab.selectedEnvironmentPresetIds ??
                                      []),
                                  ]),
                                )
                              : activeTab.selectedEnvironmentPresetIds,
                        })
                      }
                    >
                      {activeTab.multiEnvironmentMode ? '✓ ' : ''}
                      Multi-Environment
                    </StyledMultiModePill>
                  </StyledMultiModeGroup>
                </StyledMultiModeBar>

                {/* Slot 1: Cloth / Products */}
                <StyledSlotCard>
                  <StyledSlotHeader>
                    <h4>
                      1 · {activeTab.multiProductMode ? 'Products' : 'Cloth'}
                    </h4>
                    <span>
                      {activeTab.multiProductMode
                        ? `${activeMultiProductKitIds.length} product${activeMultiProductKitIds.length === 1 ? '' : 's'} selected`
                        : selectedGarment
                          ? `${includedAssetIdSet.size} of ${selectedGarment.assets.length} images active`
                          : 'Paste link or upload'}
                    </span>
                  </StyledSlotHeader>

                  {activeTab.multiProductMode ? (
                    <>
                      <StyledMultiUrlBox>
                        <textarea
                          placeholder="Paste multiple product URLs (one per line) to auto-extract each product…"
                          value={multiUrlInput}
                          onChange={(e) => setMultiUrlInput(e.target.value)}
                          disabled={importingUrl}
                        />
                        <div
                          style={{
                            alignItems: 'center',
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <span style={{ fontSize: 11, opacity: 0.7 }}>
                            Each link extracts its own Product Kit &amp; joins
                            the scene
                          </span>
                          <StyledSubtleBtn
                            type="button"
                            disabled={importingUrl || !multiUrlInput.trim()}
                            onClick={() => void handleBatchFetchProductUrls()}
                          >
                            {importingUrl
                              ? 'Extracting Links…'
                              : 'Extract All Links'}
                          </StyledSubtleBtn>
                        </div>
                      </StyledMultiUrlBox>
                      {garments.length > 0 && (
                        <StyledMultiChipRow>
                          {garments.map((g) => {
                            const isSelected = activeMultiProductKitIds.includes(
                              g.id,
                            );
                            return (
                              <StyledMultiChip
                                key={g.id}
                                data-active={isSelected ? 'true' : 'false'}
                                style={{ cursor: 'pointer' }}
                                onClick={() => toggleMultiProductKit(g.id)}
                              >
                                <span>
                                  {isSelected ? '✓ ' : '+ '}
                                  {g.name} ({g.assets.length})
                                </span>
                              </StyledMultiChip>
                            );
                          })}
                        </StyledMultiChipRow>
                      )}
                    </>
                  ) : (
                    <StyledUrlForm
                      onSubmit={(e) => void handleFetchProductUrl(e)}
                    >
                      <input
                        type="url"
                        placeholder="Paste product URL to auto-extract images…"
                        value={productUrlInput}
                        onChange={(e) => setProductUrlInput(e.target.value)}
                        disabled={importingUrl}
                      />
                      <button
                        type="submit"
                        disabled={importingUrl || !productUrlInput.trim()}
                      >
                        {importingUrl ? 'Fetching…' : 'Fetch'}
                      </button>
                    </StyledUrlForm>
                  )}

                  <StyledClothControls>
                    {garments.length > 0 ? (
                      <select
                        value={selectedGarment?.id ?? ''}
                        onChange={(e) => {
                          const g = garments.find(
                            (item) => item.id === e.target.value,
                          );
                          setRenamingKitId(null);
                          setConfirmDeleteKitId(null);
                          patchActiveTab({
                            selectedProductKitId: e.target.value || null,
                            selectedProductAssetIds:
                              g?.assets.map((a) => a.id) ?? [],
                          });
                        }}
                      >
                        {garments.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.assets.length})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        style={{
                          fontSize: 12,
                          opacity: 0.65,
                        }}
                      >
                        No garment loaded yet
                      </span>
                    )}

                    <StyledUploadLabel data-disabled={uploadingPhoto}>
                      {uploadingPhoto ? 'Uploading…' : '+ Upload'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        disabled={uploadingPhoto}
                        onChange={(e) => {
                          const list = Array.from(e.target.files ?? []);
                          if (list.length > 0) {
                            void handleManualPhotoUpload(list);
                          }
                          e.target.value = '';
                        }}
                      />
                    </StyledUploadLabel>

                    {selectedGarment && (
                      <StyledUploadLabel
                        data-disabled={uploadingPhoto}
                        title="Start a new garment with these photos"
                      >
                        + New
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          multiple
                          disabled={uploadingPhoto}
                          onChange={(e) => {
                            const list = Array.from(e.target.files ?? []);
                            if (list.length > 0) {
                              void handleManualPhotoUpload(list, {
                                createNew: true,
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </StyledUploadLabel>
                    )}

                    {selectedGarment && (
                      <>
                        <StyledSubtleBtn
                          type="button"
                          title="Rename this product kit"
                          onClick={() => {
                            setConfirmDeleteKitId(null);
                            if (renamingKitId === selectedGarment.id) {
                              setRenamingKitId(null);
                            } else {
                              setRenamingKitId(selectedGarment.id);
                              setKitNameDraft(selectedGarment.name);
                            }
                          }}
                        >
                          Rename
                        </StyledSubtleBtn>
                        {confirmDeleteKitId === selectedGarment.id ? (
                          <>
                            <StyledSubtleBtn
                              type="button"
                              disabled={deletingKitId === selectedGarment.id}
                              style={{
                                borderColor: themeCssVariables.color.red,
                                color: themeCssVariables.color.red,
                              }}
                              onClick={() =>
                                void handleDeleteProductKit(selectedGarment.id)
                              }
                            >
                              {deletingKitId === selectedGarment.id
                                ? '…'
                                : 'Confirm'}
                            </StyledSubtleBtn>
                            <StyledSubtleBtn
                              type="button"
                              disabled={deletingKitId === selectedGarment.id}
                              onClick={() => setConfirmDeleteKitId(null)}
                            >
                              ×
                            </StyledSubtleBtn>
                          </>
                        ) : (
                          <StyledSubtleBtn
                            type="button"
                            style={{ color: themeCssVariables.color.red }}
                            title="Delete this product kit"
                            onClick={() => {
                              setRenamingKitId(null);
                              setConfirmDeleteKitId(selectedGarment.id);
                            }}
                          >
                            Delete
                          </StyledSubtleBtn>
                        )}
                      </>
                    )}
                  </StyledClothControls>

                  {selectedGarment && renamingKitId === selectedGarment.id && (
                    <StyledUrlForm
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameProductKit(selectedGarment);
                      }}
                    >
                      <input
                        type="text"
                        value={kitNameDraft}
                        onChange={(e) => setKitNameDraft(e.target.value)}
                        placeholder="Product kit name"
                        disabled={savingKitName}
                      />
                      <button
                        type="submit"
                        disabled={savingKitName || !kitNameDraft.trim()}
                      >
                        {savingKitName ? 'Saving…' : 'Save'}
                      </button>
                      <StyledSubtleBtn
                        type="button"
                        onClick={() => setRenamingKitId(null)}
                      >
                        Cancel
                      </StyledSubtleBtn>
                    </StyledUrlForm>
                  )}

                  {selectedGarment && selectedGarment.assets.length > 0 && (
                    <StyledNumberedGrid>
                      {selectedGarment.assets.map((item, idx) => {
                        const included = includedAssetIdSet.has(item.id);
                        return (
                          <StyledClothThumb
                            key={item.id}
                            data-included={included}
                          >
                            <StyledImageNumBadge>
                              Image {idx + 1}
                            </StyledImageNumBadge>
                            <img
                              src={studioMediaUrl(item.imagePath)}
                              alt={`Image ${idx + 1}`}
                              title="Click to include/exclude this image"
                              onClick={() => handleToggleGarmentAsset(item.id)}
                            />
                            <StyledThumbActions>
                              <button
                                type="button"
                                disabled={idx === 0}
                                title="Move left"
                                onClick={() =>
                                  void handleMoveGarmentAsset(idx, -1)
                                }
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                disabled={
                                  idx === selectedGarment.assets.length - 1
                                }
                                title="Move right"
                                onClick={() =>
                                  void handleMoveGarmentAsset(idx, 1)
                                }
                              >
                                →
                              </button>
                              <button
                                type="button"
                                title="Remove image"
                                onClick={() =>
                                  void handleRemoveGarmentAsset(item.id)
                                }
                              >
                                ×
                              </button>
                            </StyledThumbActions>
                          </StyledClothThumb>
                        );
                      })}
                    </StyledNumberedGrid>
                  )}
                </StyledSlotCard>

                {/* Slot 2: Avatar */}
                <StyledSlotCard>
                  <StyledSlotHeader>
                    <h4>
                      2 · {activeTab.multiCharacterMode ? 'Avatars' : 'Avatar'}
                    </h4>
                    <div style={{ alignItems: 'center', display: 'flex', gap: 6 }}>
                      <span>
                        {activeTab.multiCharacterMode
                          ? `${activeMultiAvatarIds.length} cast selected`
                          : 'Shared agency library'}
                      </span>
                      {(selectedAvatar || activeMultiAvatarIds.length > 0) && (
                        <StyledSubtleBtn
                          type="button"
                          title="Clear selected avatar"
                          onClick={() =>
                            patchActiveTab({
                              selectedAvatarPresetId: null,
                              selectedAvatarPresetIds: [],
                            })
                          }
                        >
                          Clear
                        </StyledSubtleBtn>
                      )}
                    </div>
                  </StyledSlotHeader>
                  {activeTab.multiCharacterMode &&
                    activeMultiAvatarIds.length > 0 && (
                      <StyledMultiChipRow>
                        {activeMultiAvatarIds.map((aid) => {
                          const p = avatarPresets.find((item) => item.id === aid);
                          if (!p) return null;
                          return (
                            <StyledMultiChip key={aid} data-active="true">
                              <span>{p.name}</span>
                              <button
                                type="button"
                                title="Remove avatar"
                                onClick={() => removeMultiAvatar(aid)}
                              >
                                ×
                              </button>
                            </StyledMultiChip>
                          );
                        })}
                      </StyledMultiChipRow>
                    )}
                  <StyledPickerTrigger
                    type="button"
                    onClick={() => setLibraryModal('AVATAR')}
                  >
                    <StyledPickerThumb>
                      {selectedAvatar?.thumbnailPath ? (
                        <img
                          src={studioMediaUrl(selectedAvatar.thumbnailPath)}
                          alt={selectedAvatar.name}
                        />
                      ) : selectedAvatar ? (
                        initials(selectedAvatar.name)
                      ) : (
                        '+'
                      )}
                    </StyledPickerThumb>
                    <StyledPickerMeta>
                      <strong>
                        {activeTab.multiCharacterMode
                          ? '+ Add Avatar to Cast'
                          : selectedAvatar?.name ?? 'Choose an Avatar'}
                      </strong>
                      <span>
                        {activeTab.multiCharacterMode
                          ? 'Click to add multiple characters from your agency library'
                          : selectedAvatar?.description ||
                            'Pick from saved models or add a new avatar'}
                      </span>
                    </StyledPickerMeta>
                    <StyledChangeLabel>
                      {activeTab.multiCharacterMode ? 'Add →' : 'Browse →'}
                    </StyledChangeLabel>
                  </StyledPickerTrigger>
                </StyledSlotCard>

                {/* Slot 3: Environment */}
                <StyledSlotCard>
                  <StyledSlotHeader>
                    <h4>
                      3 ·{' '}
                      {activeTab.multiEnvironmentMode
                        ? 'Environments'
                        : 'Environment'}
                    </h4>
                    <div style={{ alignItems: 'center', display: 'flex', gap: 6 }}>
                      <span>
                        {activeTab.multiEnvironmentMode
                          ? `${activeMultiEnvironmentIds.length} scenes selected`
                          : 'Carried into AI Video'}
                      </span>
                      {(selectedEnvironment ||
                        activeMultiEnvironmentIds.length > 0) && (
                        <StyledSubtleBtn
                          type="button"
                          title="Clear selected environment"
                          onClick={() =>
                            patchActiveTab({
                              selectedEnvironmentPresetId: null,
                              selectedEnvironmentPresetIds: [],
                            })
                          }
                        >
                          Clear
                        </StyledSubtleBtn>
                      )}
                    </div>
                  </StyledSlotHeader>
                  {activeTab.multiEnvironmentMode &&
                    activeMultiEnvironmentIds.length > 0 && (
                      <StyledMultiChipRow>
                        {activeMultiEnvironmentIds.map((eid) => {
                          const p = environmentPresets.find(
                            (item) => item.id === eid,
                          );
                          if (!p) return null;
                          return (
                            <StyledMultiChip key={eid} data-active="true">
                              <span>{p.name}</span>
                              <button
                                type="button"
                                title="Remove environment"
                                onClick={() => removeMultiEnvironment(eid)}
                              >
                                ×
                              </button>
                            </StyledMultiChip>
                          );
                        })}
                      </StyledMultiChipRow>
                    )}
                  <StyledPickerTrigger
                    type="button"
                    onClick={() => setLibraryModal('ENVIRONMENT')}
                  >
                    <StyledPickerThumb>
                      {selectedEnvironment?.thumbnailPath ? (
                        <img
                          src={studioMediaUrl(
                            selectedEnvironment.thumbnailPath,
                          )}
                          alt={selectedEnvironment.name}
                        />
                      ) : selectedEnvironment ? (
                        initials(selectedEnvironment.name)
                      ) : (
                        '+'
                      )}
                    </StyledPickerThumb>
                    <StyledPickerMeta>
                      <strong>
                        {activeTab.multiEnvironmentMode
                          ? '+ Add Environment Scene'
                          : selectedEnvironment?.name ?? 'Choose an Environment'}
                      </strong>
                      <span>
                        {activeTab.multiEnvironmentMode
                          ? 'Click to add multiple locations for multi-scene shoots'
                          : selectedEnvironment?.description ||
                            'Pick a scene — locked into Step 2 automatically'}
                      </span>
                    </StyledPickerMeta>
                    <StyledChangeLabel>
                      {activeTab.multiEnvironmentMode ? 'Add →' : 'Browse →'}
                    </StyledChangeLabel>
                  </StyledPickerTrigger>
                </StyledSlotCard>

                <StyledPrimaryCta
                  type="button"
                  disabled={busyGenerate || !selectedGarment}
                  onClick={() => void handleGenerateCharacterSheet()}
                >
                  {busyGenerate
                    ? 'Queuing…'
                    : `Generate Character Sheet · ${sheetCost}`}
                </StyledPrimaryCta>
              </StyledBuilderStack>

              {/* Right: Generated Character Sheets */}
              <StyledGalleryColumn>
                <StyledGalleryHeader>
                  <h3>Character Sheets</h3>
                  <span>{characterSheets.length} saved</span>
                </StyledGalleryHeader>

                {activeCharJobs.map((job) => (
                  <StyledProgressCard key={job.id}>
                    <div
                      style={{
                        display: 'flex',
                        fontSize: 12,
                        fontWeight: 600,
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>{job.title}</span>
                      <span>
                        {job.status} · {job.progress}%
                      </span>
                    </div>
                    <StyledProgressTrack>
                      <StyledProgressFill style={{ width: `${job.progress}%` }} />
                    </StyledProgressTrack>
                  </StyledProgressCard>
                ))}

                {characterSheets.length === 0 ? (
                  <StyledEmptyState>
                    Pick your Cloth, Avatar, and Environment on the left to
                    generate your first Character Sheet.
                  </StyledEmptyState>
                ) : (
                  <StyledAssetGrid>
                    {characterSheets.map((sheet) => {
                      const meta = sheet.metadata ?? {};
                      const envName =
                        typeof meta.environmentName === 'string'
                          ? meta.environmentName
                          : null;
                      const avatarName =
                        typeof meta.avatarName === 'string'
                          ? meta.avatarName
                          : null;
                      return (
                        <StyledAssetCard
                          key={sheet.id}
                          data-selected={sheet.id === selectedCharSheet?.id}
                        >
                          <StyledAssetMedia
                            style={{ cursor: 'zoom-in' }}
                            title="Click to zoom full-size"
                            onClick={() => setLightboxSheet(sheet)}
                          >
                            <img
                              src={studioMediaUrl(sheet.mediaPath)}
                              alt={sheet.title}
                            />
                          </StyledAssetMedia>
                          <StyledAssetFooter>
                            <strong>{sheet.title}</strong>
                            {(avatarName || envName) && (
                              <StyledMetaChips>
                                {avatarName && (
                                  <StyledMiniChip>{avatarName}</StyledMiniChip>
                                )}
                                {envName && (
                                  <StyledMiniChip>{envName}</StyledMiniChip>
                                )}
                              </StyledMetaChips>
                            )}
                            <div
                              style={{
                                display: 'flex',
                                gap: 6,
                                width: '100%',
                              }}
                            >
                              <StyledSubtleBtn
                                type="button"
                                style={{ flex: 1, padding: '6px 8px' }}
                                onClick={() => setLightboxSheet(sheet)}
                              >
                                Zoom
                              </StyledSubtleBtn>
                              <a
                                href={studioMediaUrl(sheet.mediaPath)}
                                download={`${sheet.title.replace(/[^a-z0-9-_]+/gi, '_')}.png`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  alignItems: 'center',
                                  border: `1px solid ${themeCssVariables.border.color.medium}`,
                                  borderRadius: 7,
                                  color: themeCssVariables.font.color.secondary,
                                  display: 'inline-flex',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  padding: '6px 8px',
                                  textDecoration: 'none',
                                }}
                              >
                                ↓
                              </a>
                              {confirmDeleteSheetId === sheet.id ? (
                                <>
                                  <StyledSubtleBtn
                                    type="button"
                                    disabled={deletingSheetId === sheet.id}
                                    style={{
                                      borderColor: themeCssVariables.color.red,
                                      color: themeCssVariables.color.red,
                                      padding: '6px 8px',
                                    }}
                                    onClick={() =>
                                      void handleDeleteCharacterSheet(sheet.id)
                                    }
                                  >
                                    {deletingSheetId === sheet.id
                                      ? '…'
                                      : 'Confirm'}
                                  </StyledSubtleBtn>
                                  <StyledSubtleBtn
                                    type="button"
                                    disabled={deletingSheetId === sheet.id}
                                    style={{ padding: '6px 7px' }}
                                    onClick={() =>
                                      setConfirmDeleteSheetId(null)
                                    }
                                  >
                                    ×
                                  </StyledSubtleBtn>
                                </>
                              ) : (
                                <StyledSubtleBtn
                                  type="button"
                                  style={{
                                    color: themeCssVariables.color.red,
                                    padding: '6px 8px',
                                  }}
                                  title="Delete this character sheet"
                                  onClick={() =>
                                    setConfirmDeleteSheetId(sheet.id)
                                  }
                                >
                                  Delete
                                </StyledSubtleBtn>
                              )}
                            </div>
                            <StyledPrimaryCta
                              type="button"
                              style={{ padding: '8px 12px', fontSize: 12 }}
                              onClick={() =>
                                handleUseCharacterSheetForVideo(sheet)
                              }
                            >
                              Use for Video →
                            </StyledPrimaryCta>
                          </StyledAssetFooter>
                        </StyledAssetCard>
                      );
                    })}
                  </StyledAssetGrid>
                )}
              </StyledGalleryColumn>
            </StyledTwoCol>
          ) : activeTab.stage === 'VIDEO_GENERATION' ? (
            /* ================= STEP 2: AI VIDEO ================= */
            <StyledTwoCol>
              <StyledBuilderStack>
                <StyledMultiModeBar>
                  <StyledMultiModeLabel>Scene Modes</StyledMultiModeLabel>
                  <StyledMultiModeGroup>
                    <StyledMultiModePill
                      type="button"
                      data-on={activeTab.multiProductMode ? 'true' : 'false'}
                      onClick={() =>
                        patchActiveTab({
                          multiProductMode: !activeTab.multiProductMode,
                          selectedProductKitIds:
                            !activeTab.multiProductMode && selectedGarment
                              ? Array.from(
                                  new Set([
                                    selectedGarment.id,
                                    ...(activeTab.selectedProductKitIds ?? []),
                                  ]),
                                )
                              : activeTab.selectedProductKitIds,
                        })
                      }
                    >
                      {activeTab.multiProductMode ? '✓ ' : ''}Multi-Product
                    </StyledMultiModePill>
                    <StyledMultiModePill
                      type="button"
                      data-on={activeTab.multiCharacterMode ? 'true' : 'false'}
                      onClick={() =>
                        patchActiveTab({
                          multiCharacterMode: !activeTab.multiCharacterMode,
                          selectedCharacterAssetIds:
                            !activeTab.multiCharacterMode && effectiveCharSheet
                              ? Array.from(
                                  new Set([
                                    effectiveCharSheet.id,
                                    ...(activeTab.selectedCharacterAssetIds ??
                                      []),
                                  ]),
                                )
                              : activeTab.selectedCharacterAssetIds,
                        })
                      }
                    >
                      {activeTab.multiCharacterMode ? '✓ ' : ''}Multi-Character
                    </StyledMultiModePill>
                    <StyledMultiModePill
                      type="button"
                      data-on={
                        activeTab.multiEnvironmentMode ? 'true' : 'false'
                      }
                      onClick={() =>
                        patchActiveTab({
                          multiEnvironmentMode: !activeTab.multiEnvironmentMode,
                          selectedEnvironmentPresetIds:
                            !activeTab.multiEnvironmentMode &&
                            selectedEnvironment
                              ? Array.from(
                                  new Set([
                                    selectedEnvironment.id,
                                    ...(activeTab.selectedEnvironmentPresetIds ??
                                      []),
                                  ]),
                                )
                              : activeTab.selectedEnvironmentPresetIds,
                        })
                      }
                    >
                      {activeTab.multiEnvironmentMode ? '✓ ' : ''}
                      Multi-Environment
                    </StyledMultiModePill>
                  </StyledMultiModeGroup>
                </StyledMultiModeBar>

                <StyledSlotCard>
                  <StyledSlotHeader>
                    <h4>
                      {activeTab.multiCharacterMode
                        ? 'Characters / Sheets'
                        : 'Character Sheet (Optional)'}
                    </h4>
                    <div style={{ alignItems: 'center', display: 'flex', gap: 6 }}>
                      <StyledTogglePill
                        type="button"
                        data-on={activeTab.useCharacterSheet ? 'true' : 'false'}
                        aria-pressed={activeTab.useCharacterSheet}
                        onClick={() =>
                          patchActiveTab({
                            useCharacterSheet: !activeTab.useCharacterSheet,
                          })
                        }
                      >
                        <StyledToggleDot
                          data-on={
                            activeTab.useCharacterSheet ? 'true' : 'false'
                          }
                        />
                        {activeTab.useCharacterSheet ? 'ON' : 'Skipped'}
                      </StyledTogglePill>
                      {activeTab.useCharacterSheet && (
                        <StyledSubtleBtn
                          type="button"
                          onClick={() =>
                            patchActiveTab({ stage: 'CHARACTER_SHEET' })
                          }
                        >
                          Change
                        </StyledSubtleBtn>
                      )}
                    </div>
                  </StyledSlotHeader>

                  {activeTab.useCharacterSheet ? (
                    effectiveCharSheet ? (
                      <>
                        <div
                          style={{
                            alignItems: 'center',
                            display: 'flex',
                            gap: 12,
                          }}
                        >
                          <StyledPickerThumb style={{ height: 64, width: 50 }}>
                            <img
                              src={studioMediaUrl(effectiveCharSheet.mediaPath)}
                              alt={effectiveCharSheet.title}
                            />
                          </StyledPickerThumb>
                          <StyledPickerMeta>
                            <strong>{effectiveCharSheet.title}</strong>
                            <span>
                              {selectedVideoGarment
                                ? `${selectedVideoGarment.name} · ${selectedVideoProductAssets.length} product photo${selectedVideoProductAssets.length === 1 ? '' : 's'}`
                                : 'Character Sheet ready'}
                            </span>
                          </StyledPickerMeta>
                        </div>

                        {activeTab.multiCharacterMode &&
                          characterSheets.length > 1 && (
                            <StyledMultiChipRow>
                              {characterSheets.map((sheet) => {
                                const activeIds =
                                  activeTab.selectedCharacterAssetIds.length > 0
                                    ? activeTab.selectedCharacterAssetIds
                                    : [effectiveCharSheet.id];
                                const selected = activeIds.includes(sheet.id);
                                return (
                                  <StyledMultiChip
                                    key={sheet.id}
                                    data-active={selected ? 'true' : 'false'}
                                    style={{ cursor: 'pointer' }}
                                    onClick={() =>
                                      toggleMultiCharSheet(sheet.id)
                                    }
                                  >
                                    <span>
                                      {selected ? '✓ ' : '+ '}
                                      {sheet.title}
                                    </span>
                                  </StyledMultiChip>
                                );
                              })}
                            </StyledMultiChipRow>
                          )}

                        {!activeTab.multiEnvironmentMode ? (
                          <StyledLockedEnvPill>
                            <span>🔒 {lockedEnvironmentName}</span>
                            <small>Same environment</small>
                          </StyledLockedEnvPill>
                        ) : (
                          <>
                            {activeMultiEnvironmentIds.length > 0 && (
                              <StyledMultiChipRow>
                                {activeMultiEnvironmentIds.map((eid) => {
                                  const p = environmentPresets.find(
                                    (item) => item.id === eid,
                                  );
                                  if (!p) return null;
                                  return (
                                    <StyledMultiChip
                                      key={eid}
                                      data-active="true"
                                    >
                                      <span>{p.name}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeMultiEnvironment(eid)
                                        }
                                      >
                                        ×
                                      </button>
                                    </StyledMultiChip>
                                  );
                                })}
                              </StyledMultiChipRow>
                            )}
                            <StyledPickerTrigger
                              type="button"
                              onClick={() => setLibraryModal('ENVIRONMENT')}
                            >
                              <StyledPickerThumb>🌄</StyledPickerThumb>
                              <StyledPickerMeta>
                                <strong>+ Add Environment Scene</strong>
                                <span>
                                  Unlocked — select multiple locations for this
                                  video
                                </span>
                              </StyledPickerMeta>
                              <StyledChangeLabel>Add →</StyledChangeLabel>
                            </StyledPickerTrigger>
                          </>
                        )}
                      </>
                    ) : (
                      <div
                        style={{
                          alignItems: 'center',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 8,
                          justifyContent: 'space-between',
                        }}
                      >
                        <span style={{ fontSize: 12, opacity: 0.72 }}>
                          No Character Sheet selected yet — pick one in Step 1, or
                          skip and use Product Photos + Reference Video directly.
                        </span>
                        <StyledSubtleBtn
                          type="button"
                          onClick={() =>
                            patchActiveTab({ useCharacterSheet: false })
                          }
                        >
                          Skip Character Sheet →
                        </StyledSubtleBtn>
                      </div>
                    )
                  ) : (
                    <>
                      <StyledPromptHint>
                        {videoCastIds.length > 0 ? (
                          <>
                            Skipped — replaces the person in your Reference
                            Video with the <strong>cast below</strong>, each
                            wearing the garment you pick. Shots, timing and
                            camera moves stay the same.
                          </>
                        ) : (
                          <>
                            Skipped — generates directly from your{' '}
                            <strong>Product Photos + Reference Video</strong>{' '}
                            (keeps the person &amp; motion from your Reference
                            Video).
                          </>
                        )}
                      </StyledPromptHint>
                      {activeTab.multiCharacterMode && (
                        <>
                          {videoCastIds.length > 0 && (
                            <StyledCastList aria-label="Who wears what">
                              {videoCastIds.map((aid) => {
                                const avatarPreset = avatarPresets.find(
                                  (item) => item.id === aid,
                                );
                                if (!avatarPreset) return null;
                                const wornKitIds = videoCastOutfits[aid] ?? [];
                                return (
                                  <StyledCastRow key={aid}>
                                    <StyledCastAvatar>
                                      {avatarPreset.thumbnailPath ? (
                                        <img
                                          src={studioMediaUrl(
                                            avatarPreset.thumbnailPath,
                                          )}
                                          alt={avatarPreset.name}
                                        />
                                      ) : (
                                        initials(avatarPreset.name)
                                      )}
                                    </StyledCastAvatar>
                                    <StyledCastMeta>
                                      <strong>{avatarPreset.name}</strong>
                                      {videoCastProductKitIds.length > 0 ? (
                                        <StyledCastWearsRow>
                                          <span>wears</span>
                                          {videoCastProductKitIds.map(
                                            (kitId) => {
                                              const garment = garments.find(
                                                (item) => item.id === kitId,
                                              );
                                              if (!garment) return null;
                                              const isWorn =
                                                wornKitIds.includes(kitId);
                                              return (
                                                <StyledCastGarmentChip
                                                  key={kitId}
                                                  type="button"
                                                  aria-pressed={isWorn}
                                                  title={garment.name}
                                                  onClick={() =>
                                                    handleToggleCastOutfit(
                                                      aid,
                                                      kitId,
                                                    )
                                                  }
                                                >
                                                  {garment.name}
                                                </StyledCastGarmentChip>
                                              );
                                            },
                                          )}
                                        </StyledCastWearsRow>
                                      ) : (
                                        <StyledCastWearsRow>
                                          <span>
                                            Pick a product above to dress this
                                            person.
                                          </span>
                                        </StyledCastWearsRow>
                                      )}
                                    </StyledCastMeta>
                                    <StyledCastRemoveButton
                                      type="button"
                                      aria-label={`Remove ${avatarPreset.name} from cast`}
                                      onClick={() => removeMultiAvatar(aid)}
                                    >
                                      ×
                                    </StyledCastRemoveButton>
                                  </StyledCastRow>
                                );
                              })}
                              {unwornCastProductKitIds.length > 0 && (
                                <StyledCastWarning>
                                  Nobody is wearing{' '}
                                  {unwornCastProductKitIds
                                    .map(
                                      (kitId) =>
                                        garments.find(
                                          (item) => item.id === kitId,
                                        )?.name ?? 'a selected product',
                                    )
                                    .join(', ')}
                                  . Tap it on a person to put it in the video.
                                </StyledCastWarning>
                              )}
                            </StyledCastList>
                          )}
                          <StyledPickerTrigger
                            type="button"
                            onClick={() => setLibraryModal('AVATAR')}
                          >
                            <StyledPickerThumb>👥</StyledPickerThumb>
                            <StyledPickerMeta>
                              <strong>+ Add Avatar to Video Cast</strong>
                              <span>
                                Select multiple people from your agency library
                              </span>
                            </StyledPickerMeta>
                            <StyledChangeLabel>Add →</StyledChangeLabel>
                          </StyledPickerTrigger>
                        </>
                      )}
                      {activeTab.multiEnvironmentMode &&
                        activeMultiEnvironmentIds.length > 0 && (
                          <StyledMultiChipRow>
                            {activeMultiEnvironmentIds.map((eid) => {
                              const p = environmentPresets.find(
                                (item) => item.id === eid,
                              );
                              if (!p) return null;
                              return (
                                <StyledMultiChip key={eid} data-active="true">
                                  <span>{p.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => removeMultiEnvironment(eid)}
                                  >
                                    ×
                                  </button>
                                </StyledMultiChip>
                              );
                            })}
                          </StyledMultiChipRow>
                        )}
                      <StyledPickerTrigger
                        type="button"
                        onClick={() => setLibraryModal('ENVIRONMENT')}
                      >
                        <StyledPickerThumb>
                          {selectedEnvironment?.thumbnailPath ? (
                            <img
                              src={studioMediaUrl(
                                selectedEnvironment.thumbnailPath,
                              )}
                              alt={selectedEnvironment.name}
                            />
                          ) : (
                            '🌄'
                          )}
                        </StyledPickerThumb>
                        <StyledPickerMeta>
                          <strong>
                            {activeTab.multiEnvironmentMode
                              ? '+ Add Environment Scene'
                              : selectedEnvironment
                                ? `Environment: ${selectedEnvironment.name}`
                                : "Keep Reference Video's environment"}
                          </strong>
                          <span>
                            {activeTab.multiEnvironmentMode
                              ? `${activeMultiEnvironmentIds.length} environment${activeMultiEnvironmentIds.length === 1 ? '' : 's'} selected`
                              : selectedEnvironment
                                ? 'Overriding background setting'
                                : 'Optional — click to pick a custom environment'}
                          </span>
                        </StyledPickerMeta>
                        <StyledChangeLabel>
                          {activeTab.multiEnvironmentMode
                            ? 'Add →'
                            : selectedEnvironment
                              ? 'Change →'
                              : 'Optional →'}
                        </StyledChangeLabel>
                      </StyledPickerTrigger>
                      {(selectedEnvironment ||
                        activeMultiEnvironmentIds.length > 0) && (
                        <StyledSubtleBtn
                          type="button"
                          onClick={() =>
                            patchActiveTab({
                              selectedEnvironmentPresetId: null,
                              selectedEnvironmentPresetIds: [],
                            })
                          }
                        >
                          Reset to Reference Video environment
                        </StyledSubtleBtn>
                      )}
                    </>
                  )}
                </StyledSlotCard>

                {(!effectiveCharSheet || activeTab.multiProductMode) && (
                  <StyledSlotCard>
                    <StyledSlotHeader>
                      <h4>
                        {activeTab.multiProductMode
                          ? 'Products (Multi-Product)'
                          : 'Product Photos'}
                      </h4>
                      <span>
                        {activeTab.multiProductMode
                          ? `${activeMultiProductKitIds.length} product${activeMultiProductKitIds.length === 1 ? '' : 's'} selected`
                          : `${selectedVideoProductAssets.length} selected for API`}
                      </span>
                    </StyledSlotHeader>

                    {activeTab.multiProductMode ? (
                      <>
                        <StyledMultiUrlBox>
                          <textarea
                            placeholder="Paste multiple product URLs (one per line) to extract each product…"
                            value={multiUrlInput}
                            onChange={(e) => setMultiUrlInput(e.target.value)}
                            disabled={importingUrl}
                          />
                          <div
                            style={{
                              alignItems: 'center',
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <span style={{ fontSize: 11, opacity: 0.7 }}>
                              All selected products are staged into the video
                            </span>
                            <StyledSubtleBtn
                              type="button"
                              disabled={importingUrl || !multiUrlInput.trim()}
                              onClick={() => void handleBatchFetchProductUrls()}
                            >
                              {importingUrl
                                ? 'Extracting Links…'
                                : 'Extract All Links'}
                            </StyledSubtleBtn>
                          </div>
                        </StyledMultiUrlBox>
                        {garments.length > 0 && (
                          <StyledMultiChipRow>
                            {garments.map((g) => {
                              const isSelected =
                                activeMultiProductKitIds.includes(g.id);
                              return (
                                <StyledMultiChip
                                  key={g.id}
                                  data-active={isSelected ? 'true' : 'false'}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => toggleMultiProductKit(g.id)}
                                >
                                  <span>
                                    {isSelected ? '✓ ' : '+ '}
                                    {g.name} ({g.assets.length})
                                  </span>
                                </StyledMultiChip>
                              );
                            })}
                          </StyledMultiChipRow>
                        )}
                      </>
                    ) : (
                      <StyledUrlForm onSubmit={handleFetchProductUrl}>
                        <input
                          type="url"
                          value={productUrlInput}
                          onChange={(e) => setProductUrlInput(e.target.value)}
                          placeholder="Paste product URL to auto-import images…"
                          disabled={importingUrl}
                        />
                        <button
                          type="submit"
                          disabled={importingUrl || !productUrlInput.trim()}
                        >
                          {importingUrl ? 'Fetching…' : 'Fetch'}
                        </button>
                      </StyledUrlForm>
                    )}

                    <StyledClothControls>
                      {garments.length > 0 ? (
                        <select
                          value={selectedGarment?.id ?? ''}
                          onChange={(e) => {
                            const g = garments.find(
                              (item) => item.id === e.target.value,
                            );
                            patchActiveTab({
                              selectedProductKitId: e.target.value || null,
                              selectedProductAssetIds:
                                g?.assets.map((a) => a.id) ?? [],
                            });
                          }}
                        >
                          {garments.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name} ({g.assets.length})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span style={{ fontSize: 12, opacity: 0.65 }}>
                          No product kit yet
                        </span>
                      )}

                      <StyledUploadLabel data-disabled={uploadingPhoto}>
                        {uploadingPhoto ? 'Uploading…' : '+ Upload'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          multiple
                          disabled={uploadingPhoto}
                          onChange={(e) => {
                            const list = Array.from(e.target.files ?? []);
                            if (list.length > 0) {
                              void handleManualPhotoUpload(list);
                            }
                            e.target.value = '';
                          }}
                        />
                      </StyledUploadLabel>
                    </StyledClothControls>

                    {selectedGarment && selectedGarment.assets.length > 0 && (
                      <StyledNumberedGrid>
                        {selectedGarment.assets.map((item, idx) => {
                          const included = includedAssetIdSet.has(item.id);
                          return (
                            <StyledClothThumb
                              key={item.id}
                              data-included={included}
                            >
                              <StyledImageNumBadge>
                                Image {idx + 1}
                              </StyledImageNumBadge>
                              <img
                                src={studioMediaUrl(item.imagePath)}
                                alt={`Image ${idx + 1}`}
                                title="Click to include/exclude this photo"
                                onClick={() =>
                                  handleToggleGarmentAsset(item.id)
                                }
                              />
                              <StyledThumbActions>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  title="Move left"
                                  onClick={() =>
                                    void handleMoveGarmentAsset(idx, -1)
                                  }
                                >
                                  ←
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    idx === selectedGarment.assets.length - 1
                                  }
                                  title="Move right"
                                  onClick={() =>
                                    void handleMoveGarmentAsset(idx, 1)
                                  }
                                >
                                  →
                                </button>
                                <button
                                  type="button"
                                  title="Remove image"
                                  onClick={() =>
                                    void handleRemoveGarmentAsset(item.id)
                                  }
                                >
                                  ×
                                </button>
                              </StyledThumbActions>
                            </StyledClothThumb>
                          );
                        })}
                      </StyledNumberedGrid>
                    )}
                  </StyledSlotCard>
                )}

                <StyledSlotCard>
                  <StyledSlotHeader>
                    <h4>Reference Video</h4>
                    <div style={{ alignItems: 'center', display: 'flex', gap: 8 }}>
                      <span>Motion &amp; camera guide</span>
                      {selectedRefVideo && (
                        <StyledSubtleBtn
                          type="button"
                          title="Clear selected reference video"
                          onClick={() =>
                            patchActiveTab({
                              selectedReferenceVideoId: null,
                              geminiPromptMeta: null,
                            })
                          }
                        >
                          Clear
                        </StyledSubtleBtn>
                      )}
                      <StyledSubtleUploadLabel title="Upload a new reference video and trim it before saving">
                        + Upload
                        <input
                          type="file"
                          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            if (file) {
                              setPendingRefTrimFile(file);
                            }
                            e.target.value = '';
                          }}
                        />
                      </StyledSubtleUploadLabel>
                    </div>
                  </StyledSlotHeader>
                  <StyledPickerTrigger
                    type="button"
                    onClick={() => setLibraryModal('REFERENCE_VIDEO')}
                  >
                    <StyledPickerThumb>
                      {selectedRefVideo?.thumbnailPath ? (
                        <img
                          src={studioMediaUrl(selectedRefVideo.thumbnailPath)}
                          alt={selectedRefVideo.title}
                        />
                      ) : selectedRefVideo ? (
                        '▶'
                      ) : (
                        '+'
                      )}
                    </StyledPickerThumb>
                    <StyledPickerMeta>
                      <strong>
                        {selectedRefVideo?.title ?? 'Choose Reference Video'}
                      </strong>
                      <span>
                        {selectedRefVideo
                          ? effectiveRefDurationSec !== null
                            ? `${Math.round(effectiveRefDurationSec)}s · Output ${activeTab.videoDurationAutoMatched ? 'auto-matched to' : 'set to'} ${activeTab.videoDurationSec}s${selectedRefVideo.aiVideoAnalysis?.analysisText ? ' · Analyzed' : ''}`
                            : `Detecting length… · ${selectedRefVideo.notes || selectedRefVideo.originalFileName}${selectedRefVideo.aiVideoAnalysis?.analysisText ? ' · Analyzed' : ''}`
                          : 'Pick from Reference Video Library or upload new'}
                      </span>
                    </StyledPickerMeta>
                    <StyledChangeLabel>Library →</StyledChangeLabel>
                  </StyledPickerTrigger>
                  {selectedRefVideo && (
                    <div
                      style={{
                        alignItems: 'center',
                        display: 'flex',
                        gap: 6,
                        justifyContent: 'flex-end',
                        marginTop: 6,
                      }}
                    >
                      <StyledSubtleBtn
                        type="button"
                        disabled={deletingRefVideoId === selectedRefVideo.id}
                        onClick={() => setEditingRefVideo(selectedRefVideo)}
                        title="Trim this uploaded reference video"
                      >
                        ✂ Trim Video
                      </StyledSubtleBtn>
                      {confirmDeleteRefVideoId === selectedRefVideo.id ? (
                        <>
                          <StyledSubtleBtn
                            type="button"
                            disabled={deletingRefVideoId === selectedRefVideo.id}
                            style={{
                              borderColor: themeCssVariables.color.red,
                              color: themeCssVariables.color.red,
                            }}
                            onClick={() =>
                              void handleDeleteReferenceVideo(
                                selectedRefVideo.id,
                              )
                            }
                          >
                            {deletingRefVideoId === selectedRefVideo.id
                              ? 'Deleting…'
                              : 'Confirm Delete'}
                          </StyledSubtleBtn>
                          <StyledSubtleBtn
                            type="button"
                            disabled={deletingRefVideoId === selectedRefVideo.id}
                            onClick={() => setConfirmDeleteRefVideoId(null)}
                          >
                            Cancel
                          </StyledSubtleBtn>
                        </>
                      ) : (
                        <StyledSubtleBtn
                          type="button"
                          style={{ color: themeCssVariables.color.red }}
                          onClick={() =>
                            setConfirmDeleteRefVideoId(selectedRefVideo.id)
                          }
                          title="Delete this reference video from library"
                        >
                          Delete
                        </StyledSubtleBtn>
                      )}
                    </div>
                  )}
                </StyledSlotCard>

                <DeliveryStudioVideoPromptPanel
                  geminiConfigured={Boolean(
                    workspace?.providerConfig?.geminiConfigured,
                  )}
                  geminiModelId={effectivePromptModelId}
                  geminiSource={workspace?.providerConfig?.geminiSource ?? null}
                  availableModels={
                    workspace?.providerConfig?.geminiAvailableModels
                  }
                  savingModel={savingPromptModel}
                  onChangeModel={handleChangePromptModel}
                  autoPromptWithGemini={activeTab.autoPromptWithGemini}
                  onToggleAutoPrompt={(next) => {
                    if (!next && activeTab.geminiPromptMeta) {
                      patchActiveTab({
                        autoPromptWithGemini: false,
                        videoMasterPrompt: '',
                        geminiPromptMeta: null,
                      });
                    } else {
                      if (next) {
                        clearAutoAttemptedKey(videoPromptInputKey);
                      }
                      patchActiveTab({ autoPromptWithGemini: next });
                    }
                  }}
                  prompt={activeTab.videoMasterPrompt}
                  onChangePrompt={(next) =>
                    patchActiveTab({ videoMasterPrompt: next })
                  }
                  onResetPrompt={() => {
                    markAutoAttemptedKey(videoPromptInputKey);
                    patchActiveTab({
                      videoMasterPrompt: '',
                      geminiPromptMeta: null,
                    });
                  }}
                  promptExpanded={promptExpanded}
                  onTogglePromptExpanded={() => setPromptExpanded((v) => !v)}
                  analyzingPrompt={analyzingPrompt}
                  refiningPrompt={refiningPrompt}
                  onAnalyze={(opts) => void handleAnalyzeVideoPrompt(opts)}
                  onRefinePrompt={handleRefineVideoPrompt}
                  onOpenProviderSettings={() => setProviderModalOpen(true)}
                  selectedRefVideo={selectedRefVideo}
                  effectiveCharSheet={effectiveCharSheet}
                  selectedProductAssets={selectedVideoProductAssets}
                  isStaleForMedia={Boolean(
                    activeTab.geminiPromptMeta &&
                      activeTab.geminiPromptMeta.key !== videoPromptInputKey,
                  )}
                  promptMeta={activeTab.geminiPromptMeta}
                />

                <StyledPrimaryCta
                  type="button"
                  disabled={
                    busyGenerate ||
                    analyzingPrompt ||
                    !selectedRefVideo ||
                    (!effectiveCharSheet &&
                      selectedVideoProductAssets.length === 0 &&
                      !activeTab.videoMasterPrompt.trim())
                  }
                  onClick={() => void handleGenerateVideo()}
                >
                  {busyGenerate
                    ? activeTab.autoPromptWithGemini &&
                      !activeTab.videoMasterPrompt.trim()
                      ? 'Analyzing & Queuing…'
                      : 'Queuing…'
                    : `Generate AI Video · ${videoCost}`}
                </StyledPrimaryCta>
                <StyledCostCaption>{videoCostCaption}</StyledCostCaption>

                {(effectiveCharSheet ||
                  selectedVideoProductAssets.length > 0 ||
                  selectedRefVideo) && (
                  <DeliveryStudioApiInputInspector
                    snapshot={plannedVideoApiSnapshot}
                    buttonLabel="Inspect API Input (Preview)"
                    isPreview
                  />
                )}
              </StyledBuilderStack>

              {/* Right: Generated AI Videos */}
              <StyledGalleryColumn>
                <StyledGalleryHeader>
                  <h3>Generated AI Videos</h3>
                  <span>{generatedVideos.length} videos</span>
                </StyledGalleryHeader>

                {activeVideoJobs.map((job) => (
                  <StyledProgressCard key={job.id}>
                    <div
                      style={{
                        display: 'flex',
                        fontSize: 12,
                        fontWeight: 600,
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>{job.title}</span>
                      <span>
                        {job.status} · {job.progress}%
                      </span>
                    </div>
                    <StyledProgressTrack>
                      <StyledProgressFill style={{ width: `${job.progress}%` }} />
                    </StyledProgressTrack>
                    {job.apiRequest && (
                      <DeliveryStudioApiInputInspector
                        snapshot={job.apiRequest}
                        buttonLabel="Inspect API Input"
                      />
                    )}
                  </StyledProgressCard>
                ))}

                {recentFailedVideoJobs.map((job) => (
                  <StyledProgressCard key={job.id}>
                    <div
                      style={{
                        alignItems: 'center',
                        display: 'flex',
                        fontSize: 12,
                        fontWeight: 600,
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>{job.title}</span>
                      <div style={{ alignItems: 'center', display: 'flex', gap: 6 }}>
                        <span style={{ color: themeCssVariables.font.color.danger }}>
                          FAILED
                        </span>
                        <StyledSubtleBtn
                          type="button"
                          disabled={retryingJobId === job.id}
                          style={{ padding: '2px 8px', fontSize: 11 }}
                          onClick={() => void handleRetryFailedJob(job.id)}
                        >
                          {retryingJobId === job.id ? 'Retrying…' : 'Retry'}
                        </StyledSubtleBtn>
                        <StyledDismissBtn
                          type="button"
                          title="Dismiss failure notice"
                          onClick={() =>
                            setDismissedFailedJobIds((prev) => {
                              const next = new Set(prev);
                              next.add(job.id);
                              return next;
                            })
                          }
                        >
                          ×
                        </StyledDismissBtn>
                      </div>
                    </div>
                    {job.errorMessage && (
                      <div style={{ fontSize: 11, opacity: 0.85 }}>
                        {job.errorMessage}
                      </div>
                    )}
                    {job.apiRequest && (
                      <DeliveryStudioApiInputInspector
                        snapshot={job.apiRequest}
                        buttonLabel="Inspect API Input"
                      />
                    )}
                  </StyledProgressCard>
                ))}

                {generatedVideos.length === 0 ? (
                  <StyledEmptyState>
                    Pick a Reference Video on the left and click Generate AI
                    Video.
                  </StyledEmptyState>
                ) : (
                  <StyledAssetGrid>
                    {generatedVideos.map((vid) => {
                      const resolvedApi = resolveVideoApiSnapshot(vid);
                      return (
                        <StyledAssetCard
                          key={vid.id}
                          data-selected={vid.id === selectedVideo?.id}
                        >
                          <StyledAssetMedia data-video="true">
                            <video
                              src={studioMediaUrl(vid.mediaPath)}
                              poster={
                                vid.thumbnailPath
                                  ? studioMediaUrl(vid.thumbnailPath)
                                  : undefined
                              }
                              controls
                              playsInline
                              preload={vid.thumbnailPath ? 'none' : 'metadata'}
                            />
                          </StyledAssetMedia>
                          <StyledAssetFooter>
                            <strong>{vid.title}</strong>
                            <DeliveryStudioApiInputInspector
                              snapshot={resolvedApi.snapshot}
                              buttonLabel="Inspect API Input"
                              legacyNote={resolvedApi.legacyNote}
                            />
                            <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                              <StyledSubtleBtn
                                type="button"
                                style={{ flex: 1, padding: '7px 10px' }}
                                onClick={() => setEditingVideoAsset(vid)}
                              >
                                ✂ Edit / Trim
                              </StyledSubtleBtn>
                              <StyledSubtleBtn
                                type="button"
                                style={{ padding: '7px 10px' }}
                                title="Create or append an End Screen to this video"
                                onClick={() =>
                                  patchActiveTab({
                                    selectedVideoAssetId: vid.id,
                                    stage: 'END_SCREENS',
                                  })
                                }
                              >
                                + End Screen
                              </StyledSubtleBtn>
                              {confirmDeleteAssetId === vid.id ? (
                                <>
                                  <StyledSubtleBtn
                                    type="button"
                                    disabled={deletingAssetId === vid.id}
                                    style={{
                                      borderColor: themeCssVariables.color.red,
                                      color: themeCssVariables.color.red,
                                      padding: '7px 10px',
                                    }}
                                    onClick={() =>
                                      void handleDeleteVideoAsset(vid.id)
                                    }
                                  >
                                    {deletingAssetId === vid.id
                                      ? '…'
                                      : 'Confirm'}
                                  </StyledSubtleBtn>
                                  <StyledSubtleBtn
                                    type="button"
                                    disabled={deletingAssetId === vid.id}
                                    style={{ padding: '7px 8px' }}
                                    onClick={() => setConfirmDeleteAssetId(null)}
                                  >
                                    ×
                                  </StyledSubtleBtn>
                                </>
                              ) : (
                                <StyledSubtleBtn
                                  type="button"
                                  style={{
                                    color: themeCssVariables.color.red,
                                    padding: '7px 10px',
                                  }}
                                  onClick={() => setConfirmDeleteAssetId(vid.id)}
                                  title="Delete this video"
                                >
                                  Delete
                                </StyledSubtleBtn>
                              )}
                            </div>
                            <StyledPrimaryCta
                              type="button"
                              style={{ padding: '8px 12px', fontSize: 12 }}
                              onClick={() =>
                                void handleApproveVideoAndContinue(vid)
                              }
                            >
                              {vid.approved
                                ? 'Open Text Hooks & Drive →'
                                : 'Approve & Continue →'}
                            </StyledPrimaryCta>
                          </StyledAssetFooter>
                        </StyledAssetCard>
                      );
                    })}
                  </StyledAssetGrid>
                )}
              </StyledGalleryColumn>
            </StyledTwoCol>
          ) : activeTab.stage === 'BATCH_MATRIX' ? (
            /* ================= OPTIONAL BATCH (GENERAL MODE) ================= */
            <StyledBuilderStack>
              <StyledSlotCard>
                <StyledSlotHeader>
                  <h4>Batch Video Matrix</h4>
                  <StyledSubtleBtn
                    type="button"
                    onClick={() =>
                      patchActiveTab({
                        batchRows: [
                          ...activeTab.batchRows,
                          {
                            id: `row-${Date.now()}`,
                            title: `Cut ${activeTab.batchRows.length + 1}`,
                            referenceVideoId: selectedRefVideo?.id ?? '',
                            characterAssetId: selectedCharSheet?.id ?? '',
                            productKitId: selectedGarment?.id ?? '',
                            environmentOverride: '',
                          },
                        ],
                      })
                    }
                  >
                    + Add video row
                  </StyledSubtleBtn>
                </StyledSlotHeader>

                {activeTab.batchRows.map((row, idx) => (
                  <StyledBatchRowCard key={row.id}>
                    <input
                      type="text"
                      value={row.title}
                      placeholder={`Video ${idx + 1}`}
                      onChange={(e) =>
                        patchActiveTab({
                          batchRows: activeTab.batchRows.map((r) =>
                            r.id === row.id
                              ? { ...r, title: e.target.value }
                              : r,
                          ),
                        })
                      }
                    />
                    <select
                      value={row.characterAssetId}
                      onChange={(e) =>
                        patchActiveTab({
                          batchRows: activeTab.batchRows.map((r) =>
                            r.id === row.id
                              ? { ...r, characterAssetId: e.target.value }
                              : r,
                          ),
                        })
                      }
                    >
                      <option value="">Character Sheet…</option>
                      {characterSheets.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <select
                      value={row.referenceVideoId}
                      onChange={(e) =>
                        patchActiveTab({
                          batchRows: activeTab.batchRows.map((r) =>
                            r.id === row.id
                              ? { ...r, referenceVideoId: e.target.value }
                              : r,
                          ),
                        })
                      }
                    >
                      <option value="">Reference Video…</option>
                      {referenceVideos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.title}
                        </option>
                      ))}
                    </select>
                    <StyledSubtleBtn
                      type="button"
                      onClick={() =>
                        patchActiveTab({
                          batchRows: activeTab.batchRows.filter(
                            (r) => r.id !== row.id,
                          ),
                        })
                      }
                    >
                      ×
                    </StyledSubtleBtn>
                  </StyledBatchRowCard>
                ))}

                <StyledPrimaryCta
                  type="button"
                  disabled={busyGenerate || activeTab.batchRows.length === 0}
                  onClick={() => void handleRunBatch()}
                >
                  {busyGenerate
                    ? 'Queuing batch…'
                    : `Generate ${activeTab.batchRows.length} Videos`}
                </StyledPrimaryCta>
              </StyledSlotCard>
            </StyledBuilderStack>
          ) : activeTab.stage === 'END_SCREENS' ? (
            /* ================= END SCREENS STUDIO (LOGO + SAMPLE STYLE + PRODUCT -> VIDEO) ================= */
            <DeliveryStudioEndScreensStage
              companyId={activeTab.companyId}
              companyName={selectedClient?.name ?? ''}
              projectId={activeTab.projectId}
              brandLogo={workspace?.selectedClientLogo ?? null}
              videoModels={videoModels}
              defaultVideoModel={activeTab.videoModelKey}
              routingMode={activeTab.routingMode}
              presets={workspace?.presets ?? []}
              sampleVideos={endScreenSampleVideos}
              productKits={garments}
              activeProductKitId={activeTab.selectedProductKitId}
              activeProductAssetIds={activeTab.selectedProductAssetIds}
              endScreenImages={workspace?.endScreenImages ?? []}
              endScreenVideos={workspace?.endScreenVideos ?? []}
              generatedVideos={generatedVideos}
              activeJobs={activeJobs}
              selectedVideoAssetId={activeTab.selectedVideoAssetId}
              onRefetch={() => workspaceQuery.refetch()}
              onSelectProductKit={(kitId, assetIds) => {
                patchActiveTab({
                  selectedProductKitId: kitId,
                  selectedProductAssetIds: assetIds,
                });
              }}
              onCreatedAppendedVideo={(assetId) => {
                patchActiveTab({
                  selectedVideoAssetId: assetId,
                  stage: 'TEXT_HOOKS',
                });
              }}
            />
          ) : (
            /* ================= STEP 4: TEXT HOOKS & DRIVE ================= */
            <DeliveryStudioHooksStage
              companyId={activeTab.companyId}
              clientName={selectedClient?.name ?? null}
              projectId={activeTab.projectId}
              selectedVideo={selectedVideo}
              videos={generatedVideos}
              onSelectVideo={(vid) =>
                patchActiveTab({ selectedVideoAssetId: vid?.id ?? null })
              }
              hookPresets={hookPresets}
              hookDefault={workspace?.hookDefault ?? null}
              hasClientHookDefault={Boolean(workspace?.hasClientHookDefault)}
              onRefreshWorkspace={() => void workspaceQuery.refetch()}
            />
          )}
        </StyledCanvas>

        {/* Queue Dock — hidden unless toggled open or jobs are actively running */}
        {queueOpen && (
          <DeliveryStudioQueueDock
            jobs={workspace?.jobs ?? []}
            clients={clients}
            onJumpToClient={(companyId, projectId) => {
              setTabsState((prev) =>
                focusOrCreateClientTab(prev, { companyId, projectId }),
              );
            }}
            onRefresh={() => void workspaceQuery.refetch()}
          />
        )}
      </StyledShell>

      {/* Visual Library Modal (Avatars / Environments / Reference Videos) */}
      {libraryModal && (
        <DeliveryStudioLibraryModal
          mode={libraryModal}
          companyId={activeTab.companyId}
          projectId={activeTab.projectId}
          selectedId={
            libraryModal === 'AVATAR'
              ? activeTab.selectedAvatarPresetId
              : libraryModal === 'ENVIRONMENT'
                ? activeTab.selectedEnvironmentPresetId
                : activeTab.selectedReferenceVideoId
          }
          presets={presets}
          referenceVideos={referenceVideos}
          onSelectPreset={(preset) => {
            if (preset.kind === 'CASTING_PERSONA') {
              if (activeTab.multiCharacterMode) {
                const next = Array.from(
                  new Set([...activeMultiAvatarIds, preset.id]),
                );
                patchActiveTab({
                  selectedAvatarPresetId: next[0] ?? preset.id,
                  selectedAvatarPresetIds: next,
                });
              } else {
                patchActiveTab({
                  selectedAvatarPresetId: preset.id,
                  selectedAvatarPresetIds: [preset.id],
                });
              }
            } else if (preset.kind === 'ENVIRONMENT') {
              if (activeTab.multiEnvironmentMode) {
                const next = Array.from(
                  new Set([...activeMultiEnvironmentIds, preset.id]),
                );
                patchActiveTab({
                  selectedEnvironmentPresetId: next[0] ?? preset.id,
                  selectedEnvironmentPresetIds: next,
                });
              } else {
                patchActiveTab({
                  selectedEnvironmentPresetId: preset.id,
                  selectedEnvironmentPresetIds: [preset.id],
                });
              }
            }
          }}
          onSelectReferenceVideo={(video) => {
            const minSec = currentVideoModel?.capabilities.minDurationSec ?? 4;
            const maxSec = currentVideoModel?.capabilities.maxDurationSec ?? 15;
            const knownDur =
              typeof video.mediaMeta?.durationSec === 'number' &&
              Number.isFinite(video.mediaMeta.durationSec) &&
              video.mediaMeta.durationSec > 0
                ? video.mediaMeta.durationSec
                : (detectedRefDurations[video.id] ?? null);
            patchActiveTab({
              selectedReferenceVideoId: video.id,
              videoDurationAutoMatched: true,
              ...(knownDur !== null
                ? {
                    videoDurationSec: Math.max(
                      minSec,
                      Math.min(maxSec, Math.round(knownDur)),
                    ),
                  }
                : {}),
            });
          }}
          onDeletedPreset={(deletedId) => {
            if (activeTab.selectedAvatarPresetId === deletedId) {
              patchActiveTab({ selectedAvatarPresetId: null });
            }
            if (activeTab.selectedEnvironmentPresetId === deletedId) {
              patchActiveTab({ selectedEnvironmentPresetId: null });
            }
          }}
          onDeletedReferenceVideo={(deletedId) => {
            if (activeTab.selectedReferenceVideoId === deletedId) {
              patchActiveTab({
                selectedReferenceVideoId: null,
                geminiPromptMeta: null,
              });
            }
          }}
          onCreated={async () => {
            await workspaceQuery.refetch();
          }}
          onClose={() => setLibraryModal(null)}
        />
      )}

      {/* Character Sheet Full-Size Lightbox */}
      {lightboxSheet && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxSheet(null)}
          style={{
            alignItems: 'center',
            backdropFilter: 'blur(6px)',
            background: 'rgba(0,0,0,0.78)',
            display: 'flex',
            inset: 0,
            justifyContent: 'center',
            padding: 24,
            position: 'fixed',
            zIndex: 1300,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: themeCssVariables.background.primary,
              border: `1px solid ${themeCssVariables.border.color.medium}`,
              borderRadius: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              maxHeight: '92vh',
              maxWidth: '90vw',
              overflow: 'hidden',
              padding: 14,
            }}
          >
            <div
              style={{
                alignItems: 'center',
                display: 'flex',
                gap: 12,
                justifyContent: 'space-between',
              }}
            >
              <strong style={{ fontSize: 14 }}>{lightboxSheet.title}</strong>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  href={studioMediaUrl(lightboxSheet.mediaPath)}
                  download={`${lightboxSheet.title.replace(/[^a-z0-9-_]+/gi, '_')}.png`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    alignItems: 'center',
                    border: `1px solid ${themeCssVariables.border.color.medium}`,
                    borderRadius: 7,
                    color: themeCssVariables.font.color.primary,
                    display: 'inline-flex',
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '5px 10px',
                    textDecoration: 'none',
                  }}
                >
                  Download
                </a>
                <StyledSubtleBtn
                  type="button"
                  onClick={() => setLightboxSheet(null)}
                >
                  Close ×
                </StyledSubtleBtn>
              </div>
            </div>
            <img
              src={studioMediaUrl(lightboxSheet.mediaPath)}
              alt={lightboxSheet.title}
              style={{
                borderRadius: 8,
                maxHeight: '78vh',
                maxWidth: '84vw',
                objectFit: 'contain',
              }}
            />
          </div>
        </div>
      )}

      {/* Seamless Reference Video Trim Pop-Up (direct upload from Step 2) */}
      {pendingRefTrimFile && (
        <DeliveryStudioVideoTrimmerModal
          file={pendingRefTrimFile}
          companyId={activeTab.companyId}
          projectId={activeTab.projectId}
          onSaved={async (video: StudioReferenceVideoDTO) => {
            await workspaceQuery.refetch();
            const minSec = currentVideoModel?.capabilities.minDurationSec ?? 4;
            const maxSec = currentVideoModel?.capabilities.maxDurationSec ?? 15;
            const knownDur =
              typeof video.mediaMeta?.durationSec === 'number' &&
              Number.isFinite(video.mediaMeta.durationSec) &&
              video.mediaMeta.durationSec > 0
                ? video.mediaMeta.durationSec
                : null;
            patchActiveTab({
              selectedReferenceVideoId: video.id,
              videoDurationAutoMatched: true,
              ...(knownDur !== null
                ? {
                    videoDurationSec: Math.max(
                      minSec,
                      Math.min(maxSec, Math.round(knownDur)),
                    ),
                  }
                : {}),
            });
            setPendingRefTrimFile(null);
          }}
          onCancel={() => setPendingRefTrimFile(null)}
        />
      )}

      {/* Trim Already-Uploaded Reference Video Pop-Up */}
      {editingRefVideo && (
        <DeliveryStudioVideoTrimmerModal
          existingVideo={editingRefVideo}
          companyId={activeTab.companyId}
          projectId={activeTab.projectId}
          onSaved={async (video: StudioReferenceVideoDTO) => {
            await workspaceQuery.refetch();
            const minSec = currentVideoModel?.capabilities.minDurationSec ?? 4;
            const maxSec = currentVideoModel?.capabilities.maxDurationSec ?? 15;
            const knownDur =
              typeof video.mediaMeta?.durationSec === 'number' &&
              Number.isFinite(video.mediaMeta.durationSec) &&
              video.mediaMeta.durationSec > 0
                ? video.mediaMeta.durationSec
                : null;
            patchActiveTab({
              selectedReferenceVideoId: video.id,
              videoDurationAutoMatched: true,
              geminiPromptMeta: null,
              ...(knownDur !== null
                ? {
                    videoDurationSec: Math.max(
                      minSec,
                      Math.min(maxSec, Math.round(knownDur)),
                    ),
                  }
                : {}),
            });
            setEditingRefVideo(null);
            setBanner({
              tone: 'info',
              text: `Saved trimmed reference video "${video.title}"${knownDur ? ` (${knownDur.toFixed(1)}s)` : ''}.`,
            });
          }}
          onCancel={() => setEditingRefVideo(null)}
        />
      )}

      {/* Mini Multi-Clip Video Editor Pop-Up (trim AI video, add & trim extra clips -> Text Hooks) */}
      {editingVideoAsset && activeTab.companyId && (
        <DeliveryStudioVideoEditorModal
          companyId={activeTab.companyId}
          projectId={activeTab.projectId}
          initialVideo={editingVideoAsset}
          availableVideos={[
            ...generatedVideos,
            ...(workspace?.endScreenVideos ?? []),
          ]}
          primaryCtaLabel="Save & Open Text Hooks →"
          onSaved={async (savedVideo) => {
            await workspaceQuery.refetch();
            patchActiveTab({
              selectedVideoAssetId: savedVideo.id,
              stage: 'TEXT_HOOKS',
            });
            setEditingVideoAsset(null);
          }}
          onClose={() => setEditingVideoAsset(null)}
        />
      )}

      {/* Slide-over Studio Settings Drawer (behind tiny ⚙ icon) */}
      {settingsOpen && (
        <DeliveryStudioSettingsDrawer
          tab={activeTab}
          clientName={selectedClient?.name ?? null}
          isClothingBrandClient={isClothingBrandClient}
          canManageProviders={Boolean(workspace?.canManageProviders)}
          imageModels={imageModels}
          videoModels={videoModels}
          characterPresets={characterPresets}
          videoPresets={videoPresets}
          hookPresets={hookPresets}
          referenceVideoDurationSec={effectiveRefDurationSec}
          onPatchTab={patchActiveTab}
          onRefreshWorkspace={() => void workspaceQuery.refetch()}
          onOpenProviders={() => setProviderModalOpen(true)}
          onOpenPresets={() => setPresetModalOpen(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Provider API Keys & Failover Modal (opened from Settings) */}
      {workspace && (
        <DeliveryStudioProviderModal
          open={providerModalOpen}
          canManage={workspace.canManageProviders}
          config={workspace.providerConfig}
          catalog={workspace.catalog}
          onClose={() => setProviderModalOpen(false)}
          onSaved={() => void workspaceQuery.refetch()}
        />
      )}

      {/* Master Prompt Presets Modal (opened from Settings) */}
      <DeliveryStudioPresetModal
        open={presetModalOpen}
        presets={presets}
        companyId={activeTab.companyId}
        projectId={activeTab.projectId}
        onClose={() => setPresetModalOpen(false)}
        onSaved={() => void workspaceQuery.refetch()}
      />

      {/* Admin Credits & Actual Cost Ledger Modal */}
      {creditsAdminOpen && workspace?.isAdmin && (
        <DeliveryStudioCreditsAdminModal
          onClose={() => setCreditsAdminOpen(false)}
          onUpdated={() => void workspaceQuery.refetch()}
        />
      )}
    </>
  );
};
