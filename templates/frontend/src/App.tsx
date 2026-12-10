export default function App() {
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'not configured';

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: 640, margin: '0 auto' }}>
      <h1>__CONTAINER_NAME__</h1>
      <p>Frontend service is running.</p>
      <p>
        <strong>API Base URL:</strong> {apiBaseUrl}
      </p>
    </main>
  );
}
