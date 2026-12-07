import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import Constants from 'expo-constants';

// WeHaul for phones: the live web app inside a native shell, so it runs in Expo Go.
// The web app itself is unchanged; this file only adds what a phone app needs
// (back button, location, haptics, calls/texts/maps links, offline screen).
const APP_URL = Constants.expoConfig?.extra?.appUrl || 'https://wehaul-omega.vercel.app';
const APP_ORIGIN = new URL(APP_URL).origin;

// Runs in the page before WeHaul loads.
const BEFORE_LOAD = `
  (function () {
    // Behave like the installed app: hides "Add to Home Screen" tips.
    try { Object.defineProperty(navigator, 'standalone', { get: function () { return true; } }); } catch (e) {}
    // Web vibration -> real phone haptics.
    try {
      navigator.vibrate = function (pattern) {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'haptic', pattern: pattern }));
        return true;
      };
    } catch (e) {}
    // Google blocks sign-in inside embedded apps, so the email sign-in is used here.
    var style = document.createElement('style');
    style.textContent = '.google-signin{display:none!important}';
    (document.head || document.documentElement).appendChild(style);
  })();
  true;
`;

function isAppPage(url) {
  return url.startsWith(APP_ORIGIN) || url.startsWith('about:') || url.startsWith('blob:') || url.startsWith('data:');
}

function Shell() {
  const webview = useRef(null);
  const canGoBack = useRef(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // Ask once for location so drivers can share where they are during a trip.
  useEffect(() => { Location.requestForegroundPermissionsAsync().catch(() => {}); }, []);

  // Android back button: go back inside WeHaul (closes sheets, returns to Home).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current && webview.current) { webview.current.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, []);

  const onMessage = useCallback((event) => {
    let message;
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message?.type !== 'haptic') return;
    const pattern = message.pattern;
    if (Array.isArray(pattern) && pattern.length > 1) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else Haptics.impactAsync(Number(pattern) >= 12 ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  // Calls, texts, maps directions and outside pages open in the phone's own apps.
  const onShouldStart = useCallback((request) => {
    if (request.isTopFrame === false || isAppPage(request.url)) return true;
    Linking.openURL(request.url).catch(() => {});
    return false;
  }, []);

  const retry = () => { setFailed(false); setLoading(true); webview.current?.reload(); };

  return <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <WebView
      ref={webview}
      source={{ uri: APP_URL }}
      style={styles.web}
      originWhitelist={['*']}
      injectedJavaScriptBeforeContentLoaded={BEFORE_LOAD}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={onShouldStart}
      onNavigationStateChange={(state) => { canGoBack.current = state.canGoBack; }}
      onLoadEnd={() => setLoading(false)}
      onError={() => { setFailed(true); setLoading(false); }}
      onContentProcessDidTerminate={() => webview.current?.reload()}
      onRenderProcessGone={() => webview.current?.reload()}
      applicationNameForUserAgent="WeHaulApp/1.0"
      javaScriptEnabled
      domStorageEnabled
      sharedCookiesEnabled
      geolocationEnabled
      allowsBackForwardNavigationGestures
      allowsInlineMediaPlayback
      pullToRefreshEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      decelerationRate="normal"
      keyboardDisplayRequiresUserAction={false}
      textZoom={100}
    />
    {loading && !failed && <View style={styles.cover} pointerEvents="none">
      <Text style={styles.brand}>WeHaul</Text>
      <ActivityIndicator color="#20221d" />
    </View>}
    {failed && <View style={styles.cover}>
      <Text style={styles.brand}>WeHaul</Text>
      <Text style={styles.title}>You're offline</Text>
      <Text style={styles.body}>Check your connection and try again.</Text>
      <Pressable style={styles.button} onPress={retry}><Text style={styles.buttonText}>Try again</Text></Pressable>
    </View>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><Shell /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  web: { flex: 1, backgroundColor: '#fff' },
  cover: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32, backgroundColor: '#fff' },
  brand: { fontSize: 30, fontWeight: '800', letterSpacing: -1, color: '#20221d' },
  title: { fontSize: 18, fontWeight: '700', color: '#20221d' },
  body: { fontSize: 15, color: '#6c7168', textAlign: 'center' },
  button: { marginTop: 6, paddingHorizontal: 26, paddingVertical: 13, borderRadius: 12, backgroundColor: '#f1cf4b' },
  buttonText: { fontSize: 16, fontWeight: '700', color: '#20221d' },
});
