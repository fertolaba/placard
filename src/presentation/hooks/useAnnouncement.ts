import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** iOS no tiene accessibilityLiveRegion ni lee el rol "alert": VoiceOver se entera por acá (en Android y la web, por esos dos). */
export function useAnnouncement(message: string | null) {
  useEffect(() => {
    if (Platform.OS === 'ios' && message) AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  }, [message]);
}
