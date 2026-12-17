import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DeliveryAiStudioPage } from '@/delivery/studio/DeliveryAiStudioPage';
import { DeliveryStudioCreditsWidget } from '@/delivery/studio/DeliveryStudioCreditsWidget';
import {
  GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS,
  GET_DELIVERY_STUDIO_MY_CREDITS,
  GET_DELIVERY_STUDIO_WORKSPACE,
} from '@/delivery/studio/delivery-studio.graphql';

jest.mock('@/delivery/operations-pages/DeliveryOperationalPage', () => ({
  DeliveryOperationalPage: ({ children }: { children: ReactNode }) => (
    <div data-testid="operational-page">{children}</div>
  ),
}));

const MOCK_WORKSPACE = {
  isAdmin: true,
  canManageProviders: true,
  myCredits: {
    balanceCredits: 100,
    allottedCredits: 100,
    bonusCredits: 0,
    usedCredits: 0,
    isNegative: false,
  },
  catalog: [
    {
      key: 'seedance-2.5',
      label: 'Seedance 2.5',
      vendor: 'ByteDance',
      kind: 'VIDEO',
      tier: 'FLAGSHIP',
      summary: 'Test model',
      recommendedFor: [],
      capabilities: {
        supportsMultiImageRef: true,
        maxReferenceImages: 9,
        supportsReferenceVideo: true,
        supportsAudioGeneration: true,
        supportsAspectRatios: ['9:16'],
        resolutions: ['720p', '1080p'],
        defaultResolution: '1080p',
        minDurationSec: 4,
        maxDurationSec: 15,
      },
      pricing: { unit: 'PER_SECOND', baseRateUsd: 0.1 },
    },
  ],
  hookStylePresets: [],
  providerConfig: {
    defaultRoutingMode: 'AUTO_FAILOVER',
    wavespeedConfigured: true,
    wavespeedEnabled: true,
    wavespeedBaseUrl: 'https://api.wavespeed.ai',
    kieConfigured: false,
    kieEnabled: false,
    kieBaseUrl: 'https://api.kie.ai',
    geminiConfigured: false,
    geminiModelId: null,
    geminiResolvedModelId: null,
    geminiAvailableModels: [],
  },
  clients: [
    {
      id: 'comp-1',
      name: 'Belfort',
      tags: ['Clothing Brand'],
      isClothingBrand: true,
      projects: [],
    },
  ],
  selectedClientTags: ['Clothing Brand'],
  selectedClientIsClothingBrand: true,
  selectedClientLogo: null,
  presets: [],
  referenceVideos: [],
  productKits: [],
  characterSheets: [],
  generatedVideos: [
    {
      id: 'vid-1',
      companyId: 'comp-1',
      projectId: null,
      kind: 'GENERATED_VIDEO',
      productKitId: null,
      referenceVideoId: null,
      characterAssetId: null,
      presetId: null,
      jobId: null,
      title: 'Belfort Reel 1',
      promptUsed: 'Test prompt',
      modelKey: 'seedance-2.5',
      providerUsed: 'wavespeed',
      mimeType: 'video/mp4',
      sizeBytes: 1024,
      mediaMeta: { durationSec: 8 },
      approved: false,
      deliverableId: null,
      hookProjectId: null,
      tags: [],
      metadata: {},
      mediaPath: '/delivery-studio/media/studio-asset/vid-1',
      thumbnailPath: '/delivery-studio/media/studio-thumb/vid-1',
      createdAt: '2026-12-17T00:00:00.000Z',
    },
  ],
  endScreenImages: [],
  endScreenVideos: [],
  jobs: [],
  hookDefault: null,
  hasClientHookDefault: false,
};

describe('DeliveryAiStudioPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows a visible error alert with Retry when workspace loading fails', async () => {
    render(
      <MemoryRouter initialEntries={['/delivery?view=studio']}>
        <MockedProvider
          mocks={[
            {
              request: {
                query: GET_DELIVERY_STUDIO_WORKSPACE,
                variables: { companyId: null, projectId: null },
              },
              error: new Error('Studio backend temporarily unavailable'),
            },
          ]}
        >
          <DeliveryAiStudioPage />
        </MockedProvider>
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Studio backend temporarily unavailable');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('renders generated video cards with preload="none" when thumbnails exist', async () => {
    window.localStorage.setItem(
      'otogrow.aiStudio.tabs.v1',
      JSON.stringify({
        activeTabId: 'tab-video',
        tabs: [
          {
            id: 'tab-video',
            companyId: 'comp-1',
            projectId: null,
            label: 'Belfort',
            stage: 'VIDEO_GENERATION',
          },
        ],
      }),
    );

    const { container } = render(
      <MemoryRouter initialEntries={['/delivery?view=studio']}>
        <MockedProvider
          mocks={[
            {
              request: {
                query: GET_DELIVERY_STUDIO_WORKSPACE,
                variables: { companyId: 'comp-1', projectId: null },
              },
              result: {
                data: { deliveryStudioWorkspace: MOCK_WORKSPACE },
              },
            },
            {
              request: {
                query: GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS,
                variables: { companyId: 'comp-1' },
              },
              result: {
                data: {
                  deliveryStudioClientDriveFolders: {
                    connected: false,
                    clientMapped: false,
                    rootFolderId: null,
                    rootFolderName: null,
                    rootFolders: [],
                    activeMonthKey: null,
                    activeCycleLabel: null,
                    monthStartDay: null,
                    expectedMonthFolderName: null,
                    matchedMonthFolder: null,
                    monthFolders: [],
                  },
                },
              },
            },
          ]}
        >
          <DeliveryAiStudioPage />
        </MockedProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Belfort Reel 1');
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('preload')).toBe('none');
    expect(video?.getAttribute('poster')).toContain(
      '/delivery-studio/media/studio-thumb/vid-1',
    );
  });

  it('navigates from the sidebar AI Credits widget to /delivery?view=studio', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/delivery?view=home']}>
        <MockedProvider
          mocks={[
            {
              request: { query: GET_DELIVERY_STUDIO_MY_CREDITS },
              result: {
                data: {
                  deliveryStudioMyCredits: {
                    balanceCredits: 25,
                    allottedCredits: 50,
                    bonusCredits: 0,
                    usedCredits: 25,
                    isNegative: false,
                  },
                },
              },
            },
          ]}
        >
          <Routes>
            <Route
              path="/delivery"
              element={
                <>
                  <DeliveryStudioCreditsWidget />
                  <LocationEcho />
                </>
              }
            />
          </Routes>
        </MockedProvider>
      </MemoryRouter>,
    );

    const creditsButton = await screen.findByRole('button', {
      name: /AI Credits/i,
    });
    await user.click(creditsButton);

    await waitFor(() => {
      expect(screen.getByTestId('location-echo')).toHaveTextContent(
        '/delivery?view=studio',
      );
    });
  });
});

const LocationEcho = () => {
  const location = useLocation();
  return (
    <div data-testid="location-echo">{`${location.pathname}${location.search}`}</div>
  );
};
