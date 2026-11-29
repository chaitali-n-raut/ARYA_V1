import { ImportBatch } from '../types';
import { emitDataChange } from './dataEvents';
import { apiClient } from './apiClient';
class ImportBatchService {
  private batches:ImportBatch[]=[];
  public async load(){try{this.batches=await apiClient.importBatches();emitDataChange();}catch{this.batches=[];}}
  public getAll(){return this.batches;}
  public getById(id:string){return this.batches.find(b=>b.id===id)||null;}
  public async create(input:{fileName:string;uploadedById:string;uploadedByName:string;recordCount:number;skippedCount:number;id?:string}):Promise<ImportBatch>{const n=this.batches.length+1;const batch:any={id:input.id||`BATCH-${Date.now()}`,label:`Import Batch ${String(n).padStart(3,'0')}`,fileName:input.fileName,uploadedAt:new Date().toISOString(),uploadedById:input.uploadedById,uploadedByName:input.uploadedByName,recordCount:input.recordCount,skippedCount:input.skippedCount};const saved=await apiClient.createImportBatch(batch);this.batches.unshift(saved);emitDataChange();return saved;}
  public peekNextId(){let id=`BATCH-${Date.now()}`;while(this.batches.some(batch=>batch.id===id))id=`BATCH-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;return id;}
  public async updateCounts(id:string,recordCount:number,skippedCount:number):Promise<void>{const saved=await apiClient.updateImportBatch(id,{recordCount,skippedCount});const index=this.batches.findIndex(b=>b.id===id);if(index>=0)this.batches[index]=saved;emitDataChange();}
  public async remove(id:string):Promise<void>{await apiClient.deleteImportBatch(id);this.batches=this.batches.filter(b=>b.id!==id);emitDataChange();}
  public clearAll(){this.batches=[];emitDataChange();void apiClient.clearImportBatches().then(()=>this.load()).catch(()=>{});}
  public resetLocal(){this.batches=[];emitDataChange();}
}
export const importBatchService=new ImportBatchService();
