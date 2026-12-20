import { Capacitor, registerPlugin } from '@capacitor/core'
import type { AppLanguage } from '../i18n/translations'

interface SpeechBridge {
  speak(options: { text: string; language: string }): Promise<void>
  startSignal(): Promise<void>
}
const speech = registerPlugin<SpeechBridge>('SpokenAccessibility')
export function speak(text: string, language: AppLanguage): void {
  if (Capacitor.getPlatform() === 'ios') void speech.speak({ text, language }).catch(() => {})
}
export function startSignal(): void {
  if (Capacitor.getPlatform() === 'ios') void speech.startSignal().catch(() => {})
}
export function countdownPhrase(seconds: number, language: AppLanguage): string | null {
  if (seconds <= 0 || !(seconds % 30 === 0 || seconds === 20 || seconds === 15 || seconds <= 10)) return null
  if (seconds >= 60) {
    const minutes = Math.floor(seconds / 60)
    const remainder = seconds % 60
    return language === 'sv' ? `${minutes} ${minutes === 1 ? 'minut' : 'minuter'}${remainder ? ' 30 sekunder' : ''}` : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}${remainder ? ' 30 seconds' : ''}`
  }
  return `${seconds}`
}
