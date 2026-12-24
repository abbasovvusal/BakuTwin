import sys,os,pickle,time
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, pyarrow.fs as fs, pyarrow as pa, pyarrow.compute as pc
from urllib.parse import urlparse
theme,typ=sys.argv[1:3]
B=(49.28,40.17,50.45,40.68)
p=urlparse(os.environ['HTTPS_PROXY'])
kw=dict(scheme=p.scheme,host=p.hostname,port=p.port)
if p.username: kw.update(username=p.username,password=p.password)
fs.S3FileSystem
import glob
ca=os.path.expanduser('~/.ccr/ca-bundle.crt')
pa.fs.initialize_s3(fs.S3LogLevel.Error) if hasattr(pa.fs,'initialize_s3') else None
s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=kw,tls_ca_file_path=ca)
t=time.time()
files=[f.path for f in s.get_file_info(fs.FileSelector(f'overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={typ}/')) if f.is_file]
def one(f):
    for k in range(3):
        try:
            pf=pq.ParquetFile(s.open_input_file(f)); m=pf.metadata; break
        except Exception as e: err=e
    else: raise err
    idx={m.schema.column(i).path:i for i in range(m.num_columns)}
    g=[]
    for r in range(m.num_row_groups):
        R=m.row_group(r); S=lambda c:R.column(idx['bbox.'+c]).statistics
        if S('xmin').min<=B[2] and S('xmax').max>=B[0] and S('ymin').min<=B[3] and S('ymax').max>=B[1]: g.append(r)
    if not g: return None
    T=pf.read_row_groups(g); b=T['bbox'].combine_chunks()
    F=lambda c:pc.struct_field(b,c)
    k=pc.and_(pc.and_(pc.less_equal(F('xmin'),B[2]),pc.greater_equal(F('xmax'),B[0])),pc.and_(pc.less_equal(F('ymin'),B[3]),pc.greater_equal(F('ymax'),B[1])))
    return T.filter(k)
with ThreadPoolExecutor(24) as ex: R=[x for x in ex.map(one,files) if x is not None and x.num_rows]
T=pa.concat_tables(R,promote_options='default'); pickle.dump(T.to_pylist(),open(f'/tmp/osm2/{typ}.pkl','wb'))
print(typ,len(files),T.num_rows,T.column_names,round(time.time()-t))
