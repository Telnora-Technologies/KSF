import React, { useState, useRef, useEffect } from 'react';
import { Layers, Check, ChevronDown } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../utils/cn';

interface UnitSwitcherProps {
  dark?: boolean;
}

const UnitSwitcher: React.FC<UnitSwitcherProps> = ({ dark = false }) => {
  const { user, setActiveUnit } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const units = user?.units || [];
  if (units.length === 0) return null;

  const activeUnit = units.find(u => u.id === user?.activeUnitId) || units[0];

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
          dark ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-700'
        )}
        title="Switch active unit"
      >
        <Layers className="w-4 h-4" />
        <span className="max-w-[10rem] truncate">{activeUnit?.name || 'No Unit'}</span>
        {units.length > 1 && <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {isOpen && units.length > 1 && (
        <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-2 border-b border-gray-100">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">My Units</span>
          </div>
          {units.map((unit) => (
            <button
              key={unit.id}
              onClick={() => {
                setActiveUnit(unit.id);
                setIsOpen(false);
              }}
              className="w-full flex items-center justify-between px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <span>{unit.name}</span>
              {unit.id === activeUnit?.id && <Check className="w-4 h-4 text-green-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default UnitSwitcher;
