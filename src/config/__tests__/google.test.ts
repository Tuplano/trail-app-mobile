import appJson from '../../../app.json';
import { GOOGLE_IOS_CLIENT_ID } from '../google';

function urlSchemeInAppJson(): string | undefined {
  for (const plugin of appJson.expo.plugins) {
    if (Array.isArray(plugin) && plugin[0] === 'react-native-nitro-google-signin') {
      return (plugin[1] as { iosUrlScheme?: string }).iosUrlScheme;
    }
  }
  return undefined;
}

// Google returns to the app through this scheme, so changing one without the
// other would only show up on an iPhone.
it("keeps app.json's iosUrlScheme as the iOS client ID reversed", () => {
  expect(urlSchemeInAppJson()).toBe(GOOGLE_IOS_CLIENT_ID.split('.').reverse().join('.'));
});
