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

const scenarios = {
  basic: {
    title: { ko: "기본 훈련", en: "Basic exercise" },
    brief: { ko: "", en: "" },
    pressure: 0,
    intensity: 4,
  },
  identity: {
    title: { ko: "APT · 계정 이상 징후", en: "APT · Unusual account activity" },
    brief: {
      ko: "가상의 기관에서 평소와 다른 계정 활동이 발견됐습니다. 초기 단서를 놓치지 않도록 탐지 역량을 점검하세요.",
      en: "A fictional organization reports unusual account activity. Review detection readiness so early signals are noticed.",
    },
    pressure: 0,
    intensity: 5,
  },
  supplier: {
    title: { ko: "APT · 공급업체 침해 통보", en: "APT · Supplier incident notice" },
    brief: {
      ko: "가상의 공급업체가 침해를 통보했습니다. 연동 업무에 미치는 영향을 줄일 수 있도록 격리 역량을 점검하세요.",
      en: "A fictional supplier reports a compromise. Review containment readiness to limit disruption to connected operations.",
    },
    pressure: 1,
    intensity: 6,
  },
  continuity: {
    title: { ko: "APT · 핵심 서비스 중단", en: "APT · Critical service outage" },
    brief: {
      ko: "가상의 핵심 서비스가 중단됐습니다. 백업과 복구 절차를 점검해 업무 재개에 대비하세요.",
      en: "A fictional critical service is unavailable. Review backup and recovery readiness to resume operations.",
    },
    pressure: 2,
    intensity: 7,
  },
} as const;

type Scenario = keyof typeof scenarios;
const scenarioKeys = Object.keys(scenarios) as Scenario[];
const scenarioStorageKey = "artex_coevolution_scenario";

function isScenario(value: string | null): value is Scenario {
  return scenarioKeys.some((key) => key === value);
}

function roundStorageKey(scenario: Scenario) {
  return scenario === "basic" ? storageKey : `${storageKey}:${scenario}`;
}

function initialRound(scenario: Scenario) {
  return {
    completed: 0,
    pressure: scenarios[scenario].pressure as number,
    maturity: [1, 1, 1],
    residualPressure: null as number | null,
  };
}

type Round = ReturnType<typeof initialRound>;

function readRound(scenario: Scenario): Round | null {
  const saved = getLocalStorageValue(roundStorageKey(scenario));
  if (!saved) return null;

  try {
    const round: Partial<Round> | null = JSON.parse(saved);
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
          round.residualPressure < scenarios[scenario].intensity))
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
  const language = korean ? "ko" : "en";
  const [session, setSession] = useState<{ scenario: Scenario; round: Round } | null>(null);
  const [selected, setSelected] = useState(0);
  const scenario = session?.scenario ?? "basic";
  const round = session?.round ?? initialRound(scenario);
  const pressure = controls[round.pressure];

  useEffect(() => {
    function restoreRound() {
      const saved = getLocalStorageValue(scenarioStorageKey);
      const scenario = isScenario(saved) ? saved : "basic";
      setSession({ scenario, round: readRound(scenario) ?? initialRound(scenario) });
    }

    function onStorage(event: StorageEvent) {
      if (
        event.key === null ||
        event.key === scenarioStorageKey ||
        scenarioKeys.some((key) => event.key === roundStorageKey(key))
      ) {
        restoreRound();
      }
    }

    restoreRound();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function selectScenario(value: string) {
    if (!isScenario(value)) return;
    setLocalStorageValue(scenarioStorageKey, value);
    setSession({ scenario: value, round: readRound(value) ?? initialRound(value) });
    setSelected(0);
  }

  function saveRound(nextRound: Round) {
    setLocalStorageValue(roundStorageKey(scenario), JSON.stringify(nextRound));
    setSession({ scenario, round: nextRound });
  }

  function runRound() {
    const previous = readRound(scenario) ?? round;
    const maturity = previous.maturity.map((level, index) => level + Number(index === selected));
    const residualPressure = Math.max(0, scenarios[scenario].intensity - maturity[previous.pressure]);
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
        <label className="flex w-fit flex-col gap-1 text-sm">
          {korean ? "훈련 시나리오" : "Exercise scenario"}
          <select
            className="rounded-md border bg-background px-3 py-2"
            value={scenario}
            disabled={!session}
            onChange={(event) => selectScenario(event.target.value)}
          >
            <option value="basic">{scenarios.basic.title[language]}</option>
            <optgroup label={korean ? "APT 시나리오 팩" : "APT scenario pack"}>
              {scenarioKeys
                .filter((key) => key !== "basic")
                .map((key) => (
                  <option key={key} value={key}>
                    {scenarios[key].title[language]}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        {scenario !== "basic" && <p className="text-muted-foreground text-sm">{scenarios[scenario].brief[language]}</p>}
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
          <Button disabled={!session} onClick={runRound}>
            {korean ? "라운드 진행" : "Run round"}
          </Button>
          <Button
            variant="outline"
            disabled={round.completed === 0}
            onClick={() => {
              saveRound(initialRound(scenario));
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
