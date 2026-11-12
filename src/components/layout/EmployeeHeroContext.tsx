import React, { createContext, useContext, useState } from 'react';

interface EmployeeShellHeroContextValue {
  hasCustomHero: boolean;
  setHasCustomHero: (active: boolean) => void;
}

const EmployeeShellHeroContext = createContext<EmployeeShellHeroContextValue | null>(null);

export function EmployeeShellHeroProvider({ children }: { children: React.ReactNode }) {
  const [hasCustomHero, setHasCustomHero] = useState(false);

  return (
    <EmployeeShellHeroContext.Provider value={{ hasCustomHero, setHasCustomHero }}>
      {children}
    </EmployeeShellHeroContext.Provider>
  );
}

export function useEmployeeShellHero() {
  return useContext(EmployeeShellHeroContext);
}
