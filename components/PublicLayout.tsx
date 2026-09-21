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
    }
  };

  return (
    <div style={styles.container}>
      <main style={styles.content}>
        {children}
      </main>
    </div>
  );
};

export default PublicLayout;
