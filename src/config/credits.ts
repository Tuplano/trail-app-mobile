import { MAP_CREDITS, TERRAIN_CREDIT, type Credit } from './replay-map';

export type CreditGroup = {
  title: string;
  /** What Bakas uses it for, and any words the licence asks for. */
  text: string;
  links: readonly Credit[];
};

/**
 * Everyone whose maps and data Bakas uses, for the credits screen. The maps
 * show their own credits too; the rest has no map to show it on.
 */
export const DATA_CREDITS: readonly CreditGroup[] = [
  {
    title: 'Maps',
    text: 'Map data © OpenStreetMap contributors. The names and places of mountains come from OpenStreetMap too.',
    links: MAP_CREDITS,
  },
  {
    title: '3D mountains',
    text: 'The heights behind the 3D replay and the 3D view on Record.',
    links: [TERRAIN_CREDIT],
  },
  {
    title: 'Place search',
    text: 'Photon by komoot, made with OpenStreetMap.',
    links: [{ label: 'Photon', url: 'https://photon.komoot.io' }],
  },
  {
    title: 'Climb and altitude',
    // Both sentences are the licence's own words (articles 6b and 6c), so they
    // must stay as they are.
    text:
      'Our server checks heights with data produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.\n\n' +
      'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.',
    links: [
      {
        label: 'Copernicus DEM',
        url: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
      },
    ],
  },
];
