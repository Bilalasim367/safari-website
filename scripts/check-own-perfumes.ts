import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const names = ['GREEN GARNET','BLUE GARNET','BULENT','OUD EMRE','SAFARI DUSK','SERCAN','CIHAN RED','CIHAN BLACK','BORAN 07','ONYX GREEN'];
async function main(){
  const rows = await prisma.product.findMany({ where: { name: { in: names } }, select: { name:true,type:true,size:true,sizesAvailable:true,price:true,price12mlOnline:true,price50mlOnline:true,sizePrices:true } , orderBy:{name:'asc'}});
  console.log(JSON.stringify(rows,null,2));
}
main().catch(e=>{console.error(e);process.exit(1)}).finally(()=>prisma.$disconnect());
