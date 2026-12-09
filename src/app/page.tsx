import corpusData from "@/data/corpus.json";
import evalReportData from "@/data/eval_report.json";
import showcaseData from "@/data/showcase.json";
import { MotifStudioApp } from "@/components/MotifStudioApp";
import type { CreativeDNA, EvalReport, ShowcasePair } from "@/lib/types";

export default function HomePage() {
  return (
    <MotifStudioApp
      corpus={corpusData as unknown as CreativeDNA[]}
      showcasePairs={showcaseData as unknown as ShowcasePair[]}
      evalReport={evalReportData as unknown as EvalReport}
    />
  );
}
