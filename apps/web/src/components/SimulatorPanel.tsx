import { useState } from 'react';
import { startSimulator, stopSimulator, setAcceptRate } from '../lib/api';
import { useStore } from '../state/store';

export function SimulatorPanel() {
  const [count, setCount] = useState(10);
  const [acceptRate, setAcceptRateState] = useState(0.7);
  const running = useStore((s) => s.simulatorRunning);
  const setRunning = useStore((s) => s.setSimulatorRunning);

  const setRider = useStore((s) => s.setRider);
  const clearRiders = useStore((s) => s.clearRiders);
  async function handleStart() {
    clearRiders();
    const res = await startSimulator(count, acceptRate);
    const list = Array.isArray(res?.riders) ? res.riders : [];
    list.forEach((r: any) => {
      if (r?.id) setRider(r.id, { lat: r.lat, lng: r.lng });
    });
    setRunning(true);
  }
  async function handleStop() {
    await stopSimulator();
    setRunning(false);
  }

  function handleAcceptRateChange(value: number) {
    setAcceptRateState(value);
    if (running) {
      void setAcceptRate(value).catch(() => undefined);
    }
  }

  return (
    <div className="p-3 bg-white rounded shadow space-y-2">
      <h3 className="font-semibold text-sm">Simulator (Dhaka)</h3>
      <label className="block text-sm">
        Riders: {count}
        <input type="range" min={1} max={30} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full" disabled={running} />
      </label>
      <label className="block text-sm">
        Accept rate: {acceptRate.toFixed(2)}
        <input type="range" min={0} max={1} step={0.05} value={acceptRate} onChange={(e) => handleAcceptRateChange(Number(e.target.value))} className="w-full" />
      </label>
      <div className="flex gap-2">
        <button onClick={handleStart} disabled={running} className="bg-emerald-600 text-white px-3 py-1 rounded text-sm">
          Start
        </button>
        <button onClick={handleStop} disabled={!running} className="bg-red-600 text-white px-3 py-1 rounded text-sm">
          Stop
        </button>
      </div>
      <div className="text-xs text-gray-500">{running ? 'Running' : 'Stopped'}</div>
    </div>
  );
}