"use client";

import { useEffect, useState } from "react";

import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";

const storageKey = "artex_coevolution_round";

const controls = [
  { ko: "탐지 개선", en: "Improve detection" },
  { ko: "격리 강화", en: "Improve containment" },
  { ko: "복구 훈련", en: "Rehearse recovery" },
] as const;

const initialRound = {
  completed: 0,
  pressure: 0,
  maturity: [1, 1, 1],
  residualPressure: null as number | null,
};

function readRound(): typeof initialRound | null {
  const saved = getLocalStorageValue(storageKey);
  if (!saved) return null;

  try {
    const round: Partial<typeof initialRound> | null = JSON.parse(saved);
    if (
      round &&
      typeof round.completed === "number" &&
      Number.isSafeInteger(round.completed) &&
      round.completed >= 0 &&
      typeof round.pressure === "number" &&
      Number.isInteger(round.pressure) &&
      round.pressure >= 0 &&
      round.pressure < controls.length &&
      Array.isArray(round.maturity) &&
      round.maturity.length === controls.length &&
      round.maturity.every((level) => Number.isSafeInteger(level) && level >= 1) &&
      (round.residualPressure === null ||
        (typeof round.residualPressure === "number" &&
          Number.isInteger(round.residualPressure) &&
          round.residualPressure >= 0 &&
          round.residualPressure <= 3))
    ) {
      return {
        completed: round.completed,
        pressure: round.pressure,
        maturity: round.maturity,
        residualPressure: round.residualPressure,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function CoevolutionDemo() {
  const korean = useLocale() === "ko";
  const [savedRound, setSavedRound] = useState<typeof initialRound | null>(null);
  const [selected, setSelected] = useState(0);
  const round = savedRound ?? initialRound;
  const pressure = controls[round.pressure];

  useEffect(() => {
    function restoreRound() {
      setSavedRound(readRound() ?? initialRound);
    }

    function onStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) restoreRound();
    }

    restoreRound();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function saveRound(nextRound: typeof initialRound) {
    setLocalStorageValue(storageKey, JSON.stringify(nextRound));
    setSavedRound(nextRound);
  }

  function runRound() {
    const previous = readRound() ?? round;
    const maturity = previous.maturity.map((level, index) => level + Number(index === selected));
    const residualPressure = Math.max(0, 4 - maturity[previous.pressure]);
    // The next round emphasizes the weakest control. Rotate among ties.
    const nextPressure =
      [1, 2, 3]
        .map((offset) => (previous.pressure + offset) % controls.length)
        .find((index) => maturity[index] === Math.min(...maturity)) ?? 0;
    saveRound({
      completed: previous.completed + 1,
      pressure: nextPressure,
      maturity,
      residualPressure,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{korean ? "공진화 훈련" : "Co-evolution exercise"}</CardTitle>
        <CardDescription>
          {korean
            ? "방어 조치를 선택하면 성숙도가 누적되고 다음 라운드의 가상 위협은 가장 약한 방어 영역에 집중합니다."
            : "Improve a control each round. Maturity carries forward, and simulated pressure shifts to the weakest control."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm" aria-live="polite">
          {korean
            ? `라운드 ${round.completed + 1} · 가상 위협 영역 ${pressure.ko}`
            : `Round ${round.completed + 1} · Simulated pressure on ${pressure.en.toLowerCase()}`}
          {round.residualPressure !== null &&
            (korean
              ? ` · 직전 잔여 압력 ${round.residualPressure}`
              : ` · Previous residual pressure ${round.residualPressure}`)}
        </p>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-2 text-sm font-medium">{korean ? "방어 조치" : "Defensive action"}</legend>
          {controls.map((control, index) => (
            <label key={control.en} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <input
                type="radio"
                name="coevolution-control"
                checked={selected === index}
                onChange={() => setSelected(index)}
              />
              {korean ? control.ko : control.en} · Lv {round.maturity[index]}
            </label>
          ))}
        </fieldset>
        <div className="flex gap-2">
          <Button disabled={!savedRound} onClick={runRound}>
            {korean ? "라운드 진행" : "Run round"}
          </Button>
          <Button
            variant="outline"
            disabled={round.completed === 0}
            onClick={() => {
              saveRound(initialRound);
              setSelected(0);
            }}
          >
            {korean ? "훈련 초기화" : "Reset exercise"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
