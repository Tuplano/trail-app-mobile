import {
  OfflineManager,
  type OfflinePack,
  type OfflinePackStatus,
} from '@maplibre/maplibre-react-native';
import { Platform } from 'react-native';

import { OFFLINE_STYLE_URL } from '@/config/map';

import { MAX_BYTES, MAX_ZOOM, MIN_ZOOM } from '../offline-area';
import { useOfflineAreasStore } from '../offline-areas-store';

jest.mock('@maplibre/maplibre-react-native', () => ({
  OfflineManager: {
    createPack: jest.fn(),
    getPack: jest.fn(),
    getPacks: jest.fn(),
    setTileCountLimit: jest.fn(),
    deletePack: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    clearAmbientCache: jest.fn(async () => {}),
  },
}));

const manager = jest.mocked(OfflineManager);
const area = {
  name: 'Mt. Pulag',
  bounds: [120.8, 16.5, 121, 16.7] as [number, number, number, number],
};

describe('on iPhone', () => {
  const os = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'ios';
    jest.clearAllMocks();
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
    useOfflineAreasStore.setState({ areas: [] });
  });
  afterAll(() => {
    Platform.OS = os;
    jest.restoreAllMocks();
  });

  it('downloads an area, within the zoom levels the app keeps to', async () => {
    manager.createPack.mockResolvedValue({
      id: 'b',
      bounds: area.bounds,
      metadata: { name: area.name },
    } as unknown as OfflinePack);
    await useOfflineAreasStore.getState().download(area.name, area.bounds);
    expect(manager.createPack.mock.calls[0][0]).toMatchObject({
      mapStyle: OFFLINE_STYLE_URL,
      bounds: area.bounds,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    });
    expect(useOfflineAreasStore.getState().areas.map((a) => a.name)).toEqual(['Mt. Pulag']);
  });

  it("leaves MapLibre's download settings at their defaults, as OpenFreeMap asks", async () => {
    manager.getPacks.mockResolvedValue([]);
    await useOfflineAreasStore.getState().load();
    expect(manager.setTileCountLimit).not.toHaveBeenCalled();
  });

  it('stops and removes a download that grows over 50 MB', async () => {
    const pack = {
      id: 'c',
      bounds: area.bounds,
      metadata: { name: 'Manila' },
      pause: jest.fn(async () => {}),
    } as unknown as OfflinePack;
    manager.createPack.mockResolvedValue(pack);
    await useOfflineAreasStore.getState().download('Manila', area.bounds);
    const onProgress = manager.createPack.mock.calls[0][1];
    onProgress(pack, {
      state: 'active',
      completedResourceSize: MAX_BYTES + 1,
    } as OfflinePackStatus);
    await new Promise((done) => setImmediate(done));
    expect(pack.pause).toHaveBeenCalled();
    expect(manager.deletePack).toHaveBeenCalledWith('c');
    expect(useOfflineAreasStore.getState().areas).toEqual([]);
    expect(useOfflineAreasStore.getState().error).toContain('over 50 MB');
  });
});
