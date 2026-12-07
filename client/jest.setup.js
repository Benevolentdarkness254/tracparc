// A dummy public token keeps the map path (not the "unavailable" placeholder)
// under test; the map's own test overrides the config module per case.
process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ||= 'pk.jest.mock';
