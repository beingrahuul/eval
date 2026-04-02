import "./globals.css";

export const metadata = {
  title: "AI Answer Sheet Evaluator",
  description: "Evaluate answer sheets with Gemini Flash",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <main className="container">
          <header className="header">
            <h1>AI Answer Sheet Evaluator</h1>
            <p>Upload handwritten or typed answer sheets for instant, human-like grading.</p>
          </header>
          {children}
        </main>
      </body>
    </html>
  );
}
