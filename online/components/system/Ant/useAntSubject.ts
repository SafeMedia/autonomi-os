import { type AntSubject, subjectOf } from "components/system/Ant/subject";
import { useProcesses } from "contexts/process";
import { useStackOrder } from "contexts/session";

const useAntSubject = (): AntSubject | undefined => {
  const stackOrder = useStackOrder() as readonly string[] | undefined;
  const processes = useProcesses();

  return stackOrder && processes ? subjectOf(stackOrder, processes) : undefined;
};

export default useAntSubject;
