import React from 'react'
import {byWeight,measurementIssue} from './bulk'

export default function Measurements({value:d,change}){
  const necklace=d.category==='Necklaces'
  if(!necklace&&!byWeight(d.category))return null
  const field=necklace?'length_value':'weight_g'
  return <>
    <div className="pair">
      <label>{necklace?'Length':'Weight (g)'}
        <input inputMode="decimal" type="number" min="0.0001" step="any" max="99999.9999"
          value={d[field]??''} onChange={e=>change({[field]:e.target.value})}/>
      </label>
      {necklace?<label>Length unit<select value={d.length_unit||''} onChange={e=>change({length_unit:e.target.value})}>
        <option value="">Check unit</option><option value="in">Inches</option><option value="cm">cm</option><option value="mm">mm</option>
      </select></label>:d.category==='Earrings'&&<label>Weight is for<select value={d.weight_basis||''} onChange={e=>change({weight_basis:e.target.value})}>
        <option value="">Check basis</option><option value="each">One earring</option><option value="pair">The pair</option>
      </select></label>}
    </div>
    {measurementIssue(d)&&<p className="checkMeasure">{measurementIssue(d)} Confirm or clear the value before publishing.</p>}
  </>
}
