"""Independent read-only adapter based on public Epochal API docs, 2026-11-26.
No SDK code copied. No provider call has been made to validate this adapter.
"""
from dataclasses import dataclass,field
import json
import os
from urllib.request import Request,build_opener,HTTPRedirectHandler
from temporal_replay import instant,iso,nonempty

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):return None

def transport(request,timeout):
    with build_opener(NoRedirect()).open(request,timeout=timeout) as response:
        data=response.read(2_000_001)
        if len(data)>2_000_000:raise ValueError('provider response exceeds local read limit')
        return json.loads(data.decode())

@dataclass(frozen=True)
class EpochalPortal:
    as_of: str
    api_key: str=field(repr=False)
    send: object=field(default=transport,repr=False,compare=False)
    def __post_init__(self):
        instant(self.as_of);nonempty(self.api_key)
    @classmethod
    def from_environment(cls,as_of):return cls(as_of,os.environ.get('EPOCHAL_API_KEY',''))
    def request(self,operation,payload):
        if operation not in {'search','fetch'}:raise ValueError('only read-only Time Portal endpoints are exposed')
        req=Request('https://api.epochal.com/v1/time-portal/'+operation,
                    data=json.dumps(payload,ensure_ascii=False).encode(),
                    headers={'x-api-key':self.api_key,'Accept-Datetime':iso(self.as_of),'Content-Type':'application/json'},method='POST')
        # No redirects, alternate origins, retry, sandbox creation or live-web fallback.
        result=self.send(req,15)
        if not isinstance(result,dict):raise ValueError('provider object response required')
        # Official responses echo the resolved cutoff. A successful HTTP response
        # at a different/unknown instant is not usable historical evidence.
        try:
            response_instant=instant(result.get('as_of'))
        except (TypeError,ValueError,AttributeError):
            raise ValueError('provider as_of echo missing or invalid') from None
        if response_instant!=instant(self.as_of):
            raise ValueError('provider as_of differs from frozen cutoff')
        if operation=='fetch' and str(result.get('status','')).lower()!='success':
            raise ValueError('historical page unavailable; retain unknown')
        if operation=='search' and not isinstance(result.get('results'),list):raise ValueError('historical search did not return results')
        return result
    def search(self,query,num_results=3):
        nonempty(query)
        if type(num_results) is not int or not 1<=num_results<=10:raise ValueError('1..10 results required')
        return self.request('search',{'query':query,'num_results':num_results})
    def fetch(self,url,max_characters=20000):
        nonempty(url)
        if not url.startswith(('https://','http://')):raise ValueError('web URL required')
        if type(max_characters) is not int or not 1<=max_characters<=100000:raise ValueError('character limit out of range')
        return self.request('fetch',{'url':url,'max_characters':max_characters})
