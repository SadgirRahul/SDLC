import React from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import ProjectsPage from "./pages/ProjectsPage";
import ProjectWorkspace from "./pages/ProjectWorkspace";
import "./App.css";

// The tree used to be a separate page; it is now a view inside the Requirements phase.
const OldTreeRedirect = () => <Navigate to={`/projects/${useParams().projectId}/requirements`} replace />;

function App() {
  return (
    <div className="App">
      <Routes>
        <Route path="/" element={<ProjectsPage />} />
        <Route path="/projects/:projectId/requirements/tree" element={<OldTreeRedirect />} />
        <Route path="/projects/:projectId/:phase" element={<ProjectWorkspace />} />
        <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default App;
