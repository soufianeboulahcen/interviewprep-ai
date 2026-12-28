import { useState } from "react";
import { LanguageProvider } from "./i18n/LanguageContext.jsx";
import Layout from "./components/Layout.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import CvUploadPage from "./pages/CvUploadPage.jsx";
import JobDescriptionPage from "./pages/JobDescriptionPage.jsx";
import AnalysisPage from "./pages/AnalysisPage.jsx";
import InterviewPage from "./pages/InterviewPage.jsx";
import ResultsPage from "./pages/ResultsPage.jsx";
import MockInterviewsPage from "./pages/MockInterviewsPage.jsx";
import InsightsPage from "./pages/InsightsPage.jsx";
import AssistantPage from "./pages/AssistantPage.jsx";

const CV_KEY = "interviewprep.cv.v1";
const JD_KEY = "interviewprep.jobDescription.v1";

function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [cvResult, setCvResult] = useState(() => loadJson(CV_KEY));
  const [hasJob, setHasJob] = useState(() => Boolean(loadJson(JD_KEY)?.description));

  function handleCvExtracted(data) {
    setCvResult(data);
    try { localStorage.setItem(CV_KEY, JSON.stringify(data)); } catch { /* text may exceed quota; keep in memory */ }
  }

  return (
    <LanguageProvider>
    <Layout page={page} onNavigate={setPage}>
      {page === "dashboard" && (
        <DashboardPage onNavigate={setPage} hasCv={Boolean(cvResult)} hasJob={hasJob} />
      )}
      {page === "cv" && <CvUploadPage initialResult={cvResult} onExtracted={handleCvExtracted} />}
      {page === "job" && <JobDescriptionPage onSaved={() => setHasJob(true)} onNavigate={setPage} />}
      {page === "analysis" && <AnalysisPage cvResult={cvResult} hasJob={hasJob} onNavigate={setPage} />}
      {page === "mock" && <MockInterviewsPage onNavigate={setPage} />}
      {page === "interview" && <InterviewPage onNavigate={setPage} />}
      {(page === "progress" || page === "results") && <ResultsPage onNavigate={setPage} />}
      {page === "insights" && <InsightsPage onNavigate={setPage} />}
      {page === "assistant" && <AssistantPage onNavigate={setPage} />}
    </Layout>
    </LanguageProvider>
  );
}
