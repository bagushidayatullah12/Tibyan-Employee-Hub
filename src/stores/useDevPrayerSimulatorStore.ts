import { create } from 'zustand';
import {
  type SolarPrayerPhaseId,
  getRepresentativeDateForPhase,
} from '../utils/prayerTimes';

export interface DevPrayerSimulatorState {
  /**
   * The simulated Date override. When null, the application operates in Live Real-Time mode.
   */
  simulatedDate: Date | null;
  /**
   * True if auto-playing the 24-hour solar cycle preview.
   */
  isPlayingCycle: boolean;
  /**
   * Directly sets the simulated date. Pass null to return to Live Real-Time.
   */
  setSimulatedDate: (date: Date | null) => void;
  /**
   * Sets simulated time based on hours and minutes of the current day.
   */
  setSimulatedTimeOfDay: (hours: number, minutes: number) => void;
  /**
   * Sets simulated time to a nominal representative time for a specific phase.
   */
  setSimulatedPhase: (
    phaseId: SolarPrayerPhaseId,
    subVariant?: 'approaching' | 'standard'
  ) => void;
  /**
   * Resets simulation back to live real-time.
   */
  resetToLiveTime: () => void;
  /**
   * Toggles or sets cycle playback.
   */
  setIsPlayingCycle: (playing: boolean) => void;
}

export const useDevPrayerSimulatorStore = create<DevPrayerSimulatorState>((set) => ({
  simulatedDate: null,
  isPlayingCycle: false,

  setSimulatedDate: (date) =>
    set({
      simulatedDate: date,
    }),

  setSimulatedTimeOfDay: (hours, minutes) => {
    const d = new Date();
    d.setHours(hours, minutes, 0, 0);
    set({ simulatedDate: d });
  },

  setSimulatedPhase: (phaseId, subVariant = 'standard') => {
    const target = getRepresentativeDateForPhase(phaseId, new Date(), subVariant);
    set({
      simulatedDate: target,
    });
  },

  resetToLiveTime: () =>
    set({
      simulatedDate: null,
      isPlayingCycle: false,
    }),

  setIsPlayingCycle: (playing) => set({ isPlayingCycle: playing }),
}));
