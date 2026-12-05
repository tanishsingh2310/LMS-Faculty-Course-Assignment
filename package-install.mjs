/** Build and package the complete Faculty & Course Assignment installation.
 * Run from the project root: node package-install.mjs
 * Optional output path: node package-install.mjs C:\path\faculty-install.zip
 */
import { readFile, writeFile, readdir, stat, mkdir, rm, rename } from 'node:fs/promises';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const table = new Uint32Array(256);
for (let i=0; i<256; i++) { let c=i; for(let j=0;j<8;j++) c=c&1?0xedb88320^(c>>>1):c>>>1; table[i]=c>>>0; }
function crc32(data) { let c=0xffffffff; for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0; }

// Standard ZIP (deflate, UTF-8 names, CRC32). No additional dependencies.
export function createZip(entries) {
    const local=[], central=[]; let offset=0, csize=0;
    if(entries.length>65535) throw new Error('Too many files for standard ZIP.');
    for(const {name,data} of entries) {
        if(!name.startsWith('facultymanager/') || name.includes('\\') || name.split('/').includes('..')) throw new Error('Unsafe archive entry.');
        const filename=Buffer.from(name,'utf8'), compressed=deflateRawSync(data), crc=crc32(data);
        if(filename.length>65535 || data.length>0xffffffff || compressed.length>0xffffffff || offset>0xffffffff) throw new Error('Archive exceeds standard ZIP limits.');
        const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x0800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(0x21,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(compressed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(filename.length,26);
        const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(0x0800,8);d.writeUInt16LE(8,10);d.writeUInt16LE(0x21,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(compressed.length,20);d.writeUInt32LE(data.length,24);d.writeUInt16LE(filename.length,28);d.writeUInt32LE(offset,42);
        local.push(h,filename,compressed);central.push(d,filename);offset+=h.length+filename.length+compressed.length;csize+=d.length+filename.length;
    }
    if(offset+csize+22>0xffffffff)throw new Error('Archive exceeds standard ZIP limits.');
    const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(csize,12);end.writeUInt32LE(offset,16);
    return Buffer.concat([...local,...central,end]);
}
async function collect(dir) {
    const result=[];
    for(const e of await readdir(dir,{withFileTypes:true})) {
        if(e.name.startsWith('.'))continue;
        const p=join(dir,e.name);
        if(e.isSymbolicLink())throw new Error(`Unexpected symbolic link: ${p}`);
        if(e.isDirectory()) result.push(...await collect(p));
        else if(e.isFile()&&/\.(php|xml)$/.test(e.name))result.push(p);
    }
    return result;
}
async function exists(p) {try{return (await stat(p)).isFile();}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function main() {
    const version=await readFile(join(root,'version.php'),'utf8');
    const release=version.match(/\$plugin->release\s*=\s*'([0-9a-z.-]+)'/i)?.[1];
    if(!release||!version.includes("'local_facultymanager'"))throw new Error('Run this script in the Faculty & Course Assignment project root.');
    const out=resolve(process.argv[2]||join(root,'..',`facultymanager-${release}-install.zip`));
    if(!out.toLowerCase().endsWith('.zip'))throw new Error('Output must be a ZIP file.');
    if(await exists(out))throw new Error(`Output already exists: ${out}. Rename it or supply a different output path.`);
    for(const required of ['react/package.json','react/build.mjs','react/components/TableControls.jsx','react/components/ActionDialog.jsx','react/pages/AcademicRollover.jsx','react/pages/ExistingCourseImport.jsx','classes/local/staff_listing.php','classes/local/rollover.php','classes/admin/current_year_setting.php','classes/local/migration.php','db/tasks.php','db/events.php','db/upgrade.php']) {
        if(!await exists(join(root,required)))throw new Error(`Missing approved source file: ${required}`);
    }
    const build=join(root,'build','ui'), manifest=join(build,'manifest.json');
    // Never package an earlier build if compilation fails.
    await rm(manifest,{force:true});
    console.log('Building fresh production assets...');
    const result=spawnSync(process.execPath,[join(root,'react','build.mjs')],{cwd:join(root,'react'),stdio:'inherit'});
    if(result.error||result.status!==0)throw new Error('Production build failed. Check the compiler output. If dependencies are missing, run npm ci inside react. No installation ZIP was created.');
    const manifestBytes=await readFile(manifest);
    const entry=JSON.parse(manifestBytes.toString('utf8'))['production.jsx'];
    if(!entry||typeof entry.file!=='string'||!/^assets\/app-[A-Za-z0-9_-]+\.js$/.test(entry.file)||!Array.isArray(entry.css)||!entry.css.length||entry.css.some(f=>typeof f!=='string'||!/^assets\/app-[A-Za-z0-9_-]+\.css$/.test(f)))throw new Error('Invalid production asset manifest. No ZIP created.');
    const files=['version.php','settings.php','ajax.php','image.php','styles.css'].map(f=>join(root,f));
    for(const dir of ['classes','db','lang']) files.push(...await collect(join(root,dir)));
    const entries=[];
    for(const file of files)entries.push({name:'facultymanager/'+relative(root,file).replace(/\\/g,'/'),data:await readFile(file)});
    entries.push({name:'facultymanager/build/ui/manifest.json',data:manifestBytes});
    for(const asset of new Set([entry.file,...entry.css])) {
        const data=await readFile(join(build,asset));if(!data.length)throw new Error('Empty compiled asset: '+asset);
        entries.push({name:'facultymanager/build/ui/'+asset,data});
    }
    await mkdir(dirname(out),{recursive:true});
    const tmp=out+'.tmp-'+process.pid;
    try {await writeFile(tmp,createZip(entries),{flag:'wx'});if(await exists(out))throw new Error('Output appeared during packaging. Choose a new path.');await rename(tmp,out);} finally {await rm(tmp,{force:true});}
    console.log(`\nInstallation ZIP created: ${out}\n${entries.length} files; only production assets and server files.\nInstall on staging first. Do not uninstall an existing plugin to upgrade.`);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) main().catch(error=>{console.error(error.message);process.exitCode=1;});
