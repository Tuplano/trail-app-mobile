import { OfflineManager } from '@maplibre/maplibre-react-native';
import { Platform } from 'react-native';

import { useOfflineAreasStore } from '../offline-areas-store';

jest.mock('@maplibre/maplibre-react-native', () => ({
  OfflineManager: {
    createPack: jest.fn(),
    getPack: jest.fn(),
    deletePack: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    clearAmbientCache: jest.fn(async () => {}),
  },
}));

const manager = jest.mocked(OfflineManager);
const area = {
  id: 'a',
  name: 'Mt. Pulag',
  bounds: [120.8, 16.5, 121, 16.7] as [number, number, number, number],
  downloadedAt: 0,
  version: 'old',
  percent: 100,
  sizeBytes: 1000,
  complete: true,
  downloading: false,
};

describe('on iPhone', () => {
  const os = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'ios';
    jest.clearAllMocks();
    useOfflineAreasStore.setState({ areas: [area] });
  });
  afterAll(() => {
    Platform.OS = os;
  });

  it('refuses to start or resume a download', async () => {
    const store = useOfflineAreasStore.getState();
    await expect(store.download(area.name, area.bounds)).rejects.toThrow("aren't available");
    await expect(store.resume(area.id)).rejects.toThrow("aren't available");
    expect(manager.createPack).not.toHaveBeenCalled();
    expect(manager.getPack).not.toHaveBeenCalled();
  });

  it('refuses to update, without deleting the saved area first', async () => {
    await expect(useOfflineAreasStore.getState().update(area.id)).rejects.toThrow(
      "aren't available",
    );
    expect(manager.deletePack).not.toHaveBeenCalled();
    expect(useOfflineAreasStore.getState().areas).toEqual([area]);
  });
});
