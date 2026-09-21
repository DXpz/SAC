import React from 'react';
import { useTheme } from '../contexts/ThemeContext';

interface Props {
  children: React.ReactNode;
}

const PublicLayout: React.FC<Props> = ({ children }) => {
  const { theme } = useTheme();

  const styles = {
    container: {
      minHeight: '100vh',
      backgroundColor: theme === 'dark' ? '#0f172a' : '#f1f5f9',
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a'
    },
    content: {
      padding: '2rem 1rem',
      maxWidth: '1200px',
      margin: '0 auto'
    },
    footer: {
      padding: '1.5rem 2rem',
      textAlign: 'center' as const,
      fontSize: '12px',
      color: theme === 'dark' ? '#64748b' : '#94a3b8',
      borderTop: theme === 'dark' ? '1px solid rgba(148, 163, 184, 0.15)' : '1px solid rgba(148, 163, 184, 0.3)',
      backgroundColor: theme === 'dark' ? '#020617' : '#ffffff'
    }
  };

  return (
    <div style={styles.container}>
      <main style={styles.content}>
        {children}
      </main>

      <footer style={styles.footer}>
        <p>© {new Date().getFullYear()} INTELFON — Sistema de Atención al Cliente</p>
        <p className="mt-1">Si necesitas ayuda, contacta a soporte: <a href="mailto:soporte@intelfon.com" className="underline">soporte@intelfon.com</a></p>
      </footer>
    </div>
  );
};

export default PublicLayout;
