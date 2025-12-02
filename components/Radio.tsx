
import React, { useEffect, useRef, useState } from 'react';
import { RadioMessage, Squad, Soldier, Team } from '../types';
import { generateSquadReport } from '../services/geminiService';
import { Radio, Activity, AlertTriangle, Terminal } from 'lucide-react';

interface RadioProps {
  messages: RadioMessage[];
  selectedSquad: Squad | undefined;
  soldiers: Soldier[];
  allSquads: Squad[];
}

const RadioLog: React.FC<RadioProps> = ({ messages, selectedSquad, soldiers, allSquads }) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<string | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    setReport(null); 
  }, [selectedSquad?.id]);

  const handleRequestReport = async () => {
    if (!selectedSquad) return;
    setLoadingReport(true);
    const squadSoldiers = soldiers.filter(s => s.squadId === selectedSquad.id);
    const enemiesCount = allSquads.find(s => s.id === selectedSquad.id)?.knownEnemies.length || 0;
    const text = await generateSquadReport(selectedSquad, squadSoldiers, enemiesCount);
    setReport(text);
    setLoadingReport(false);
  };

  return (
    <div className="flex flex-col h-full w-full font-mono text-xs">
      <div className="h-10 border-b border-war-border bg-war-panel flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-2 text-green-500">
          <Terminal size={14} />
          <span className="font-bold tracking-widest uppercase">COMMS_LOG</span>
        </div>
        <div className="flex gap-1">
             <div className="w-2 h-2 bg-green-500/50 animate-pulse rounded-full"></div>
             <div className="text-[10px] text-green-500/50">LIVE</div>
        </div>
      </div>

      {selectedSquad && (
        <div className="p-4 bg-war-dark border-b border-war-border">
          <div className="flex justify-between items-start mb-2">
            <h4 className="text-[10px] font-bold text-white uppercase tracking-wider">
                UPLINK // <span className="text-team-blue">{selectedSquad.id}</span>
            </h4>
            <button 
              onClick={handleRequestReport}
              disabled={loadingReport}
              className="text-[9px] px-2 py-1 bg-war-black hover:bg-white/10 text-white border border-war-border uppercase tracking-wide transition-colors disabled:opacity-50"
            >
              {loadingReport ? 'FETCHING...' : 'REQ_SITREP'}
            </button>
          </div>
          {report && (
            <div className="text-[10px] text-green-400 p-2 bg-black border-l-2 border-green-700 font-mono leading-relaxed">
              {'>'} {report}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-war-black/50">
        {messages.length === 0 && (
            <div className="text-war-muted text-center mt-20 opacity-50">NO SIGNAL</div>
        )}
        
        {messages.map((msg) => (
          <div key={msg.id} className="flex gap-2 items-start opacity-80 hover:opacity-100 transition-opacity">
            <div className="text-[10px] text-war-muted min-w-[3.5rem] pt-0.5">
               {new Date(msg.timestamp).toLocaleTimeString([], {hour12: false, minute:'2-digit', second:'2-digit'})}
            </div>
            <div className={`flex-1 break-words ${
                msg.type === 'alert' ? 'text-red-400' : 
                msg.type === 'command' ? 'text-yellow-500' : 
                'text-war-text'
            }`}>
               <span className="text-[10px] text-war-muted mr-2 uppercase">[{msg.senderId}]</span>
               {msg.content}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="h-8 border-t border-war-border bg-war-panel flex items-center px-2">
         <div className="w-full h-4 bg-war-black border border-war-border relative overflow-hidden">
             {/* Simulated Audio Visualizer */}
             <div className="absolute bottom-0 left-0 w-1 h-2 bg-green-500 mx-1"></div>
             <div className="absolute bottom-0 left-2 w-1 h-3 bg-green-500 mx-1"></div>
             <div className="absolute bottom-0 left-4 w-1 h-1 bg-green-500 mx-1"></div>
             <div className="absolute bottom-0 left-6 w-1 h-2 bg-green-500 mx-1"></div>
             <div className="absolute bottom-0 left-8 w-1 h-3 bg-green-500 mx-1"></div>
         </div>
      </div>
    </div>
  );
};

export default RadioLog;
