import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeliveryStudioLibraryModal } from '@/delivery/studio/DeliveryStudioLibraryModal';
import { type StudioPresetDTO } from '@/delivery/studio/delivery-studio.types';

const avatarPreset = (
  id: string,
  name: string,
  overrides: Partial<StudioPresetDTO> = {},
): StudioPresetDTO => ({
  id,
  companyId: null,
  projectId: null,
  kind: 'CASTING_PERSONA',
  name,
  description: `${name} description`,
  masterPrompt: `${name} prompt`,
  thumbnailPath: `/delivery-studio/media/preset-thumb/${id}`,
  configJson: {},
  examplesJson: [],
  tags: [],
  isDefault: false,
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
  ...overrides,
});

const PRESETS = [
  avatarPreset('avatar-usa', 'usa boy 1'),
  avatarPreset('avatar-asian', 'Asian male 1'),
];

const renderModal = () => {
  const onSelectPreset = jest.fn();
  const onClose = jest.fn();
  render(
    <MockedProvider>
      <DeliveryStudioLibraryModal
        mode="AVATAR"
        companyId={null}
        projectId={null}
        selectedId={null}
        presets={PRESETS}
        referenceVideos={[]}
        onSelectPreset={onSelectPreset}
        onSelectReferenceVideo={jest.fn()}
        onDeletedPreset={jest.fn()}
        onDeletedReferenceVideo={jest.fn()}
        onCreated={jest.fn(async () => undefined)}
        onClose={onClose}
      />
    </MockedProvider>,
  );
  return { onSelectPreset, onClose };
};

describe('DeliveryStudioLibraryModal preview', () => {
  it('opens a large preview when an avatar card is clicked instead of selecting it', async () => {
    const user = userEvent.setup();
    const { onSelectPreset } = renderModal();

    await user.click(screen.getAllByText('usa boy 1')[0]);

    const dialog = screen.getByRole('dialog', { name: 'usa boy 1' });
    expect(dialog).toHaveTextContent('usa boy 1 prompt');
    expect(onSelectPreset).not.toHaveBeenCalled();
  });

  it('browses to the next avatar and uses it from the preview', async () => {
    const user = userEvent.setup();
    const { onSelectPreset, onClose } = renderModal();

    await user.click(screen.getAllByText('usa boy 1')[0]);
    await user.click(screen.getByRole('button', { name: 'Next avatar' }));
    expect(
      screen.getByRole('dialog', { name: 'Asian male 1' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use this avatar' }));
    expect(onSelectPreset).toHaveBeenCalledWith(PRESETS[1]);
    expect(onClose).toHaveBeenCalled();
  });

  it('closes the preview with Escape and keeps the library open', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();

    await user.click(screen.getAllByText('Asian male 1')[0]);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
